export type EducationLevel =
  | "below_10th"
  | "10th"
  | "12th"
  | "iti"
  | "diploma"
  | "graduate"
  | "postgraduate"
  | "doctorate"
  | "postdoctoral";

export type SocialCategory =
  | "General"
  | "OBC"
  | "SC"
  | "ST"
  | "EWS"
  | "PwBD"
  | "Ex-Serviceman";

export type GenderOption = "Male" | "Female" | "Non-Binary" | "Prefer Not to Say";

export type EmploymentStatus =
  | "Student"
  | "Unemployed"
  | "Employed"
  | "Self-Employed";

export type OpportunityType =
  | "job"
  | "scheme"
  | "scholarship"
  | "fellowship"
  | "apprenticeship"
  | "admission"
  | "grant"
  | "training"
  | "other";

export type OpportunityStatus =
  | "newly_discovered"
  | "recently_updated"
  | "verified"
  | "pending_verification"
  | "expired";

export type VerificationStatus = "verified" | "pending" | "rejected";

export type OfficialVerificationStatus =
  | "VERIFIED_OFFICIAL"
  | "OFFICIAL_SOURCE_FOUND"
  | "SECONDARY_SOURCE_ONLY"
  | "NEEDS_REVIEW"
  | "SOURCE_UNAVAILABLE"
  | "EXPIRED"
  | "WITHDRAWN"
  | "UNKNOWN";

export type EligibilityMatchStatus =
  | "eligible"
  | "potentially_eligible"
  | "requires_more_info"
  | "not_eligible";

export type SystemBEligibilityOutcome =
  | "ELIGIBLE"
  | "POTENTIALLY_ELIGIBLE"
  | "NEEDS_MORE_INFORMATION"
  | "NOT_ELIGIBLE";

export type CriterionResultStatus =
  | "pass"
  | "fail"
  | "unknown"
  | "not_applicable";

export interface UserQualificationProfile {
  userId?: string;
  dateOfBirth?: string | null; // YYYY-MM-DD
  stateCode?: string | null; // e.g., IN-UP
  district?: string | null;
  educationLevel?: EducationLevel | null;
  stream?: string | null;
  degree?: string | null;
  passingYear?: number | null;
  percentage?: number | null;
  category?: SocialCategory | null;
  gender?: GenderOption | null;
  disabilityStatus?: string | null;
  familyIncomeAnnual?: number | null;
  employmentStatus?: EmploymentStatus | null;
  workExperienceYears?: number | null;
  isDomicileVerified?: boolean;
  additionalQualifications?: string[];
  preferredCategories?: string[];
}

export interface EligibilityRules {
  id?: string;
  opportunityId?: string;
  minAge?: number | null;
  maxAge?: number | null;
  ageCutoffDate?: string | null;
  ageRelaxationRules?: Record<string, number>;
  minEducationLevel?: EducationLevel | null;
  acceptedEducationLevels?: EducationLevel[];
  acceptedDegrees?: string[];
  acceptedStreams?: string[];
  minPercentage?: number | null;
  allowedCategories?: string[];
  allowedGenders?: string[];
  domicileRequired?: boolean;
  eligibleStates?: string[];
  maxFamilyIncome?: number | null;
  minExperienceYears?: number | null;
  requiredAdditionalQualifications?: string[];
  otherConditions?: string[];
  ruleSourceExcerpt?: string | null;
  confidenceScore?: number;
}

export interface AiExtractedOpportunityData {
  opportunityTitle: string | null;
  departmentAndOrganization: string | null;
  opportunityCategory: OpportunityType | null;
  stateAndLocation: string | null;
  qualification: string | null;
  ageCriteria: string | null;
  categorySpecificConditions: string | null;
  vacancyCount: number | null;
  salaryOrStipend: string | null;
  applicationFee: string | null;
  applicationStartDate: string | null;
  lastApplicationDate: string | null;
  selectionProcess: string | null;
  officialNotificationUrl: string | null;
  officialApplicationUrl: string | null;
  importantInstructions: string | null;
  sourcePublicationDate: string | null;
}

export interface AiEligibilityExplanation {
  whyMatches: string;
  satisfiedConditions: string[];
  uncertainConditions: string[];
  additionalInfoNeeded: string[];
  supportingClause: string | null;
  isAiGenerated: true;
  disclaimer: string;
  generatedAt: string;
  modelName?: string;
}

export interface OpportunityRecord {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  opportunityType: OpportunityType;
  categoryId?: string | null;
  subCategory?: string | null;
  sourceId?: string | null;
  sourceUrl: string;
  canonicalUrl: string;
  officialNotificationUrl?: string | null;
  officialApplicationUrl?: string | null;
  pdfUrl?: string | null;
  authorityName: string;
  departmentName?: string | null;
  stateCode?: string | null;
  locationText?: string | null;
  isNational: boolean;
  status: OpportunityStatus;
  verificationStatus: VerificationStatus;
  officialVerificationStatus?: OfficialVerificationStatus;
  salaryOrStipend?: string | null;
  applicationFeeSummary?: string | null;
  selectionProcess?: string | null;
  importantInstructions?: string | null;
  aiExtractedData?: Partial<AiExtractedOpportunityData> | null;
  verificationEvidence?: string[];
  lastVerifiedAt?: string | null;
  language: string;
  publishedAt?: string | null;
  applicationStartAt?: string | null;
  applicationDeadline?: string | null;
  lastCheckedAt: string;
  lastUpdatedAt: string;
  contentHash: string;
  version: number;
  isEphemeralLiveResult?: boolean;
  rawMetadata?: Record<string, unknown>;
  eligibilityRules?: EligibilityRules | null;
}

export interface CriterionEvaluation {
  criterion:
    | "education"
    | "stream_degree"
    | "percentage"
    | "age"
    | "category"
    | "state_domicile"
    | "gender"
    | "family_income"
    | "experience"
    | "additional_qualifications";
  label: string;
  status: CriterionResultStatus;
  reason: string;
  userValue?: string;
  requiredValue?: string;
}

export interface EligibilityEvaluationResult {
  overallStatus: EligibilityMatchStatus;
  systemBOutcome?: SystemBEligibilityOutcome;
  matchScore: number; // 0 - 100 ranking score (not a probability of selection)
  criteria: CriterionEvaluation[];
  missingFields: string[];
  summaryReason: string;
  disclaimer: string;
  requiresAiInterpretation?: boolean;
}

export type SourceAdapterType =
  | "rss"
  | "atom"
  | "sitemap"
  | "html"
  | "pdf_index"
  | "api_setu"
  | "ogd_india"
  | "json_api"
  | "search_discovery";

export interface OpportunitySourceRecord {
  id: string;
  name: string;
  baseUrl: string;
  normalizedDomain: string;
  feedUrl?: string | null;
  sitemapUrl?: string | null;
  apiEndpoint?: string | null;
  authorityType: string;
  stateCode?: string | null;
  adapterType: SourceAdapterType;
  discoveryMethod: string;
  verificationStatus: "pending" | "verified" | "flagged" | "disabled";
  isOfficialGovDomain: boolean;
  isActive: boolean;
  crawlFrequencyMinutes: number;
  priorityScore: number;
  reliabilityScore: number;
  failureCount: number;
  consecutiveFailures: number;
  lastCrawledAt?: string | null;
  lastSuccessAt?: string | null;
  nextCrawlAt: string;
  lastError?: string | null;
  metadata?: Record<string, unknown>;
}

export interface SearchFilterState {
  query?: string;
  stateCode?: string;
  opportunityTypes?: OpportunityType[];
  categorySlug?: string;
  educationLevel?: EducationLevel;
  category?: SocialCategory;
  age?: number;
  maxIncome?: number;
  includeExpired?: boolean;
}

export interface AdSenseConfig {
  enabled: boolean;
  publisherId: string;
  placements: {
    homepage_banner: { enabled: boolean; slotId: string };
    search_results_sidebar: { enabled: boolean; slotId: string };
    opportunity_detail_footer: { enabled: boolean; slotId: string };
    info_page_inline: { enabled: boolean; slotId: string };
  };
}
