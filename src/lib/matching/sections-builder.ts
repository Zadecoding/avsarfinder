import type {
  DashboardMatchedOpportunity,
  PersonalizedDashboardSections,
} from "./profile-filter";

export function buildPersonalizedDashboardSections(
  allMatched: DashboardMatchedOpportunity[]
): PersonalizedDashboardSections {
  return {
    bestMatching: [...allMatched]
      .filter((m) => m.eligibility.systemBOutcome !== "NOT_ELIGIBLE")
      .sort((a, b) => b.eligibility.matchScore - a.eligibility.matchScore)
      .slice(0, 12),
    eligible: allMatched.filter((m) => m.eligibility.systemBOutcome === "ELIGIBLE"),
    potentialMatches: allMatched.filter(
      (m) => m.eligibility.systemBOutcome === "POTENTIALLY_ELIGIBLE"
    ),
    needsMoreInfo: allMatched.filter(
      (m) => m.eligibility.systemBOutcome === "NEEDS_MORE_INFORMATION"
    ),
    recentlyDiscovered: allMatched.slice(0, 12),
    closingSoon: allMatched.filter((m) => Boolean(m.opportunity.applicationDeadline)),
    newlyPublished: allMatched.slice(0, 12),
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
}
