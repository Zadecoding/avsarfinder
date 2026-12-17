import { cache } from "react";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { evaluateEligibility } from "@/lib/eligibility/engine";
import {
  assessOpportunityQuality,
  cleanReadableSummary,
  cleanReadableTitle,
  getReadableAuthorityName,
} from "@/lib/search/quality-filter";
import type {
  AdSenseConfig,
  EligibilityEvaluationResult,
  OpportunityRecord,
  SearchFilterState,
  UserQualificationProfile,
} from "@/types/domain";

export interface EnrichedOpportunity {
  opportunity: OpportunityRecord;
  eligibility: EligibilityEvaluationResult;
}

export interface PlatformStats {
  totalOpportunities: number;
  verifiedSources: number;
  discoveredSourcesPending: number;
  activeCategories: number;
  supabaseConfigured: boolean;
}

const DEFAULT_ADSENSE: AdSenseConfig = {
  enabled: false,
  publisherId: process.env.NEXT_PUBLIC_ADSENSE_PUBLISHER_ID || "",
  placements: {
    homepage_banner: { enabled: false, slotId: "" },
    search_results_sidebar: { enabled: false, slotId: "" },
    opportunity_detail_footer: { enabled: false, slotId: "" },
    info_page_inline: { enabled: false, slotId: "" },
  },
};

function mapRowToOpportunity(row: Record<string, unknown>): OpportunityRecord {
  const rawRule = Array.isArray(row.eligibility_rules)
    ? (row.eligibility_rules[0] as Record<string, unknown> | undefined)
    : (row.eligibility_rules as Record<string, unknown> | undefined);

  const sourceUrl = String(row.source_url);
  let domain = "";
  try {
    domain = new URL(sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    domain = String(row.authority_name || "");
  }
  const cleanTitle = cleanReadableTitle(String(row.title), domain);
  const rawSummary = (row.summary as string | null) ?? (row.description as string | null) ?? null;
  const cleanSum = rawSummary
    ? cleanReadableSummary(rawSummary, cleanTitle, domain)
    : null;
  const rawAuthority = String(row.authority_name || domain);
  const cleanAuthority = rawAuthority.includes(".")
    ? getReadableAuthorityName(rawAuthority, (row.state_code as string | null) ?? null)
    : rawAuthority;

  return {
    id: String(row.id),
    slug: String(row.slug),
    title: cleanTitle,
    summary: cleanSum,
    description: (row.description as string | null) ? cleanSum : null,
    opportunityType: (row.opportunity_type as OpportunityRecord["opportunityType"]) ?? "other",
    categoryId: (row.category_id as string | null) ?? null,
    subCategory: (row.sub_category as string | null) ?? null,
    sourceId: (row.source_id as string | null) ?? null,
    sourceUrl,
    canonicalUrl: String(row.canonical_url),
    officialNotificationUrl: (row.official_notification_url as string | null) ?? null,
    officialApplicationUrl: (row.official_application_url as string | null) ?? null,
    pdfUrl: (row.pdf_url as string | null) ?? null,
    authorityName: cleanAuthority,
    departmentName: (row.department_name as string | null) ?? null,
    stateCode: (row.state_code as string | null) ?? null,
    locationText: (row.location_text as string | null) ?? null,
    isNational: Boolean(row.is_national ?? true),
    status: (row.status as OpportunityRecord["status"]) ?? "newly_discovered",
    verificationStatus: (row.verification_status as OpportunityRecord["verificationStatus"]) ?? "pending",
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
    rawMetadata: (row.raw_metadata as Record<string, unknown>) ?? {},
    eligibilityRules: rawRule
      ? {
          id: String(rawRule.id),
          minAge: (rawRule.min_age as number | null) ?? null,
          maxAge: (rawRule.max_age as number | null) ?? null,
          ageCutoffDate: (rawRule.age_cutoff_date as string | null) ?? null,
          ageRelaxationRules: (rawRule.age_relaxation_rules as Record<string, number>) ?? {},
          minEducationLevel: (rawRule.min_education_level as OpportunityRecord["eligibilityRules"] extends infer T ? T extends { minEducationLevel?: infer E } ? E : never : never) ?? null,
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

export interface ExtensibleCategoryItem {
  slug: string;
  name: string;
  groupName: string;
  href: string;
  iconKey: string;
}

const DEFAULT_EXTENSIBLE_CATEGORIES: ExtensibleCategoryItem[] = [
  { slug: "job", name: "Government Jobs", groupName: "Employment", href: "/discover?type=job", iconKey: "briefcase" },
  { slug: "scheme", name: "Welfare Schemes", groupName: "Citizen Benefits", href: "/discover?type=scheme", iconKey: "landmark" },
  { slug: "scholarship", name: "Scholarships", groupName: "Education", href: "/discover?type=scholarship", iconKey: "graduation" },
  { slug: "apprenticeship", name: "Apprenticeships", groupName: "NATS & NAPS", href: "/discover?type=apprenticeship", iconKey: "wrench" },
  { slug: "fellowship", name: "Fellowships", groupName: "Research", href: "/discover?type=fellowship", iconKey: "microscope" },
  { slug: "admission", name: "Admissions & Exams", groupName: "Entrances", href: "/discover?type=admission", iconKey: "award" },
  { slug: "grant", name: "Research Grants", groupName: "R&D Funding", href: "/discover?type=grant", iconKey: "sparkles" },
  { slug: "training", name: "Skill & Training", groupName: "Certification", href: "/discover?type=training", iconKey: "compass" },
];

export async function getExtensibleCategories(): Promise<ExtensibleCategoryItem[]> {
  if (!isSupabaseConfigured()) {
    return DEFAULT_EXTENSIBLE_CATEGORIES;
  }

  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return DEFAULT_EXTENSIBLE_CATEGORIES;

    const { data } = await supabase
      .from("opportunity_categories")
      .select("slug, name, group_name, icon_name")
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .limit(24);

    if (!data || data.length === 0) {
      return DEFAULT_EXTENSIBLE_CATEGORIES;
    }

    const typeSlugs = new Set(["job", "scheme", "scholarship", "apprenticeship", "fellowship", "admission", "grant", "training"]);
    const merged = new Map<string, ExtensibleCategoryItem>();
    for (const def of DEFAULT_EXTENSIBLE_CATEGORIES) {
      merged.set(def.slug, def);
    }

    for (const row of data) {
      const slug = String(row.slug);
      const href = typeSlugs.has(slug)
        ? `/discover?type=${encodeURIComponent(slug)}`
        : `/discover?q=${encodeURIComponent(String(row.name))}`;
      merged.set(slug, {
        slug,
        name: String(row.name),
        groupName: String(row.group_name ?? "Opportunity"),
        href,
        iconKey: String(row.icon_name ?? "sparkles"),
      });
    }

    return Array.from(merged.values());
  } catch {
    return DEFAULT_EXTENSIBLE_CATEGORIES;
  }
}

export async function getPlatformStats(): Promise<PlatformStats> {
  if (!isSupabaseConfigured()) {
    return {
      totalOpportunities: 0,
      verifiedSources: 0,
      discoveredSourcesPending: 0,
      activeCategories: 16,
      supabaseConfigured: false,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return {
        totalOpportunities: 0,
        verifiedSources: 0,
        discoveredSourcesPending: 0,
        activeCategories: 16,
        supabaseConfigured: false,
      };
    }

    const [opps, sources, categories] = await Promise.all([
      supabase.from("opportunities").select("id", { count: "exact", head: true }),
      supabase
        .from("opportunity_sources")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
      supabase
        .from("opportunity_categories")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
    ]);

    return {
      totalOpportunities: opps.count ?? 0,
      verifiedSources: sources.count ?? 0,
      discoveredSourcesPending: 0,
      activeCategories: categories.count ?? 16,
      supabaseConfigured: true,
    };
  } catch {
    return {
      totalOpportunities: 0,
      verifiedSources: 0,
      discoveredSourcesPending: 0,
      activeCategories: 16,
      supabaseConfigured: true,
    };
  }
}

export async function getAdSenseConfig(): Promise<AdSenseConfig> {
  if (!isSupabaseConfigured()) return DEFAULT_ADSENSE;
  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return DEFAULT_ADSENSE;
    const { data } = await supabase
      .from("system_configs")
      .select("value")
      .eq("key", "adsense_config")
      .maybeSingle();

    if (data?.value) {
      return {
        ...DEFAULT_ADSENSE,
        ...(data.value as Partial<AdSenseConfig>),
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_ADSENSE;
}

export async function queryOpportunities(
  filters: SearchFilterState,
  userProfile?: UserQualificationProfile | null,
  limit = 40
): Promise<EnrichedOpportunity[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  let query = supabase
    .from("opportunities")
    .select("*, eligibility_rules(*)")
    .in("verification_status", ["verified", "pending"])
    .order("last_updated_at", { ascending: false })
    .limit(limit);

  if (!filters.includeExpired) {
    query = query.neq("status", "expired");
  }

  if (filters.stateCode && filters.stateCode !== "IN") {
    const cleanState = filters.stateCode.trim().toUpperCase();
    if (/^[A-Z]{2}(-[A-Z]{2})?$/.test(cleanState)) {
      query = query.or(`is_national.eq.true,state_code.eq.${cleanState}`);
    }
  }

  if (filters.opportunityTypes && filters.opportunityTypes.length > 0) {
    query = query.in("opportunity_type", filters.opportunityTypes);
  }

  if (filters.query && filters.query.trim().length > 0) {
    const q = filters.query
      .trim()
      .replace(/[%_,()*\\'"`]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    if (q.length > 0) {
      query = query.or(
        `title.ilike.%${q}%,summary.ilike.%${q}%,authority_name.ilike.%${q}%,sub_category.ilike.%${q}%`
      );
    }
  }

  const { data, error } = await query;
  if (error || !data) return [];

  const profileForEval: UserQualificationProfile = {
    ...userProfile,
    ...(filters.educationLevel && !userProfile?.educationLevel
      ? { educationLevel: filters.educationLevel }
      : {}),
    ...(filters.stateCode && !userProfile?.stateCode
      ? { stateCode: filters.stateCode }
      : {}),
    ...(filters.category && !userProfile?.category
      ? { category: filters.category }
      : {}),
  };

  return data
    .filter((row) =>
      assessOpportunityQuality({
        url: String(row.canonical_url || row.source_url || ""),
        title: String(row.title || ""),
        snippet: (row.summary as string | null) ?? (row.description as string | null) ?? "",
      }).keep
    )
    .map((row) => {
      const opportunity = mapRowToOpportunity(row as Record<string, unknown>);
      const eligibility = evaluateEligibility(opportunity, profileForEval);
      return { opportunity, eligibility };
    });
}

export async function getOpportunityBySlug(slug: string): Promise<{
  opportunity: OpportunityRecord | null;
  versions: { version_number: number; changed_fields: string[]; detected_at: string }[];
  extension: Record<string, unknown> | null;
}> {
  if (!isSupabaseConfigured()) {
    return { opportunity: null, versions: [], extension: null };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { opportunity: null, versions: [], extension: null };

  const { data } = await supabase
    .from("opportunities")
    .select("*, eligibility_rules(*)")
    .eq("slug", slug)
    .maybeSingle();

  if (!data) return { opportunity: null, versions: [], extension: null };

  const opportunity = mapRowToOpportunity(data as Record<string, unknown>);

  const { data: versions } = await supabase
    .from("opportunity_versions")
    .select("version_number, changed_fields, detected_at")
    .eq("opportunity_id", opportunity.id)
    .order("version_number", { ascending: false })
    .limit(10);

  let extension: Record<string, unknown> | null = null;
  const extTableMap: Record<string, string> = {
    job: "jobs",
    scheme: "schemes",
    scholarship: "scholarships",
    fellowship: "fellowships",
    apprenticeship: "apprenticeships",
  };
  const extTable = extTableMap[opportunity.opportunityType];
  if (extTable) {
    const { data: extData } = await supabase
      .from(extTable)
      .select("*")
      .eq("opportunity_id", opportunity.id)
      .maybeSingle();
    extension = extData as Record<string, unknown> | null;
  }

  return {
    opportunity,
    versions: (versions as { version_number: number; changed_fields: string[]; detected_at: string }[]) ?? [],
    extension,
  };
}

export const getCurrentUserContext = cache(async function getCurrentUserContext() {
  if (!isSupabaseConfigured()) {
    return { user: null, profile: null, qualifications: null, isAdmin: false, adminRole: null };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { user: null, profile: null, qualifications: null, isAdmin: false, adminRole: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { user: null, profile: null, qualifications: null, isAdmin: false, adminRole: null };
  }

  const [profileRes, qualRes, adminRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("user_qualifications").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("admin_users").select("role").eq("user_id", user.id).maybeSingle(),
  ]);

  const uq = qualRes.data;
  const qualifications: UserQualificationProfile | null = uq
    ? {
        userId: uq.user_id,
        dateOfBirth: uq.date_of_birth,
        stateCode: uq.state_code,
        district: uq.district,
        educationLevel: uq.education_level,
        stream: uq.stream,
        degree: uq.degree,
        passingYear: uq.passing_year,
        percentage: uq.percentage !== null ? Number(uq.percentage) : null,
        category: uq.category,
        gender: uq.gender,
        disabilityStatus: uq.disability_status,
        familyIncomeAnnual:
          uq.family_income_annual !== null ? Number(uq.family_income_annual) : null,
        employmentStatus: uq.employment_status,
        workExperienceYears:
          uq.work_experience_years !== null ? Number(uq.work_experience_years) : null,
        isDomicileVerified: uq.is_domicile_verified,
        additionalQualifications: Array.isArray(uq.additional_qualifications)
          ? uq.additional_qualifications
          : [],
        preferredCategories: Array.isArray(uq.preferred_categories)
          ? uq.preferred_categories
          : [],
      }
    : null;

  return {
    user,
    profile: profileRes.data,
    qualifications,
    isAdmin: Boolean(adminRes.data),
    adminRole: (adminRes.data?.role as string | undefined) ?? null,
  };
});
