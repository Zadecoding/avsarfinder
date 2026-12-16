import { evaluateEligibility } from "@/lib/eligibility/engine";
import type {
  EligibilityEvaluationResult,
  EligibilityMatchStatus,
  OpportunityRecord,
  SystemBEligibilityOutcome,
  UserQualificationProfile,
} from "@/types/domain";

const STATUS_TO_SYSTEM_B: Record<EligibilityMatchStatus, SystemBEligibilityOutcome> = {
  eligible: "ELIGIBLE",
  potentially_eligible: "POTENTIALLY_ELIGIBLE",
  requires_more_info: "NEEDS_MORE_INFORMATION",
  not_eligible: "NOT_ELIGIBLE",
};

const COMPLEX_RULE_PATTERNS =
  /\b(relaxation|equivalent|or\s+any\s+recognized|ex-servicem[ae]n|pwbd|disability|domicile|reserved|creamy\s+layer|lateral|preference|desirable|concession)\b/i;

export function mapToSystemBOutcome(
  status: EligibilityMatchStatus
): SystemBEligibilityOutcome {
  return STATUS_TO_SYSTEM_B[status];
}

export function requiresComplexRuleInterpretation(
  opportunity: OpportunityRecord,
  deterministic: EligibilityEvaluationResult
): boolean {
  if (deterministic.overallStatus === "not_eligible") {
    return false;
  }

  const ruleText = [
    opportunity.eligibilityRules?.ruleSourceExcerpt ?? "",
    ...(opportunity.eligibilityRules?.otherConditions ?? []),
    opportunity.aiExtractedData?.qualification ?? "",
    opportunity.aiExtractedData?.ageCriteria ?? "",
    opportunity.aiExtractedData?.categorySpecificConditions ?? "",
    opportunity.importantInstructions ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  if (ruleText.trim().length < 25) return false;

  if (
    deterministic.overallStatus === "potentially_eligible" ||
    deterministic.overallStatus === "requires_more_info"
  ) {
    return true;
  }

  return COMPLEX_RULE_PATTERNS.test(ruleText);
}

/**
 * System B3: Deterministic Eligibility Calculation Engine.
 * Gemini never overrides explicit official conditions calculated here.
 */
export function calculateSystemBEligibility(
  opportunity: OpportunityRecord,
  profile: UserQualificationProfile | null | undefined
): EligibilityEvaluationResult & {
  systemBOutcome: SystemBEligibilityOutcome;
  requiresAiInterpretation: boolean;
} {
  const base = evaluateEligibility(opportunity, profile);
  const systemBOutcome = mapToSystemBOutcome(base.overallStatus);
  const requiresAiInterpretation = requiresComplexRuleInterpretation(opportunity, base);

  return {
    ...base,
    systemBOutcome,
    requiresAiInterpretation,
  };
}
