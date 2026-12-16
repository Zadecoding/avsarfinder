import { describe, expect, it } from "vitest";
import {
  calculateProfileCompletion,
  computeAgeOnDate,
  evaluateEligibility,
} from "@/lib/eligibility/engine";
import type { OpportunityRecord, UserQualificationProfile } from "@/types/domain";

function makeOpportunity(overrides: Partial<OpportunityRecord> = {}): OpportunityRecord {
  return {
    id: "opp-1",
    slug: "test-opp-1",
    title: "Test Government Recruitment",
    summary: "Official test fixture",
    description: null,
    opportunityType: "job",
    sourceUrl: "https://example.gov.in/notice",
    canonicalUrl: "https://example.gov.in/notice",
    authorityName: "Test Commission",
    stateCode: "IN",
    isNational: true,
    status: "verified",
    verificationStatus: "verified",
    language: "en",
    lastCheckedAt: "2026-12-01T00:00:00Z",
    lastUpdatedAt: "2026-12-01T00:00:00Z",
    contentHash: "abc123",
    version: 1,
    ...overrides,
  };
}

describe("Deterministic Eligibility Engine", () => {
  it("computes exact age on cutoff date", () => {
    expect(computeAgeOnDate("2000-06-15", "2026-06-14")).toBe(25);
    expect(computeAgeOnDate("2000-06-15", "2026-06-15")).toBe(26);
  });

  it("marks eligible when all structured criteria pass", () => {
    const opp = makeOpportunity({
      eligibilityRules: {
        minAge: 18,
        maxAge: 27,
        ageCutoffDate: "2026-01-01",
        minEducationLevel: "graduate",
        acceptedStreams: ["Any"],
        minPercentage: 55,
      },
    });
    const profile: UserQualificationProfile = {
      dateOfBirth: "2002-05-10",
      educationLevel: "graduate",
      stream: "Science",
      degree: "B.Sc",
      percentage: 68,
      stateCode: "IN-UP",
      category: "General",
    };

    const result = evaluateEligibility(opp, profile);
    expect(result.overallStatus).toBe("eligible");
    expect(result.criteria.every((c) => c.status === "pass")).toBe(true);
  });

  it("applies explicit category age relaxation without inventing unstated rules", () => {
    const opp = makeOpportunity({
      eligibilityRules: {
        minAge: 18,
        maxAge: 27,
        ageCutoffDate: "2026-01-01",
        ageRelaxationRules: { OBC: 3, SC: 5, ST: 5 },
        minEducationLevel: "12th",
      },
    });

    // Age 29 on 2026-01-01: fails for General, passes for OBC (+3 = 30)
    const obcProfile: UserQualificationProfile = {
      dateOfBirth: "1996-05-01",
      educationLevel: "graduate",
      category: "OBC",
    };
    expect(evaluateEligibility(opp, obcProfile).overallStatus).toBe("eligible");

    const genProfile: UserQualificationProfile = {
      dateOfBirth: "1996-05-01",
      educationLevel: "graduate",
      category: "General",
    };
    expect(evaluateEligibility(opp, genProfile).overallStatus).toBe("not_eligible");
  });

  it("never assumes eligibility from missing profile fields", () => {
    const opp = makeOpportunity({
      eligibilityRules: {
        minAge: 21,
        maxAge: 30,
        minEducationLevel: "graduate",
        maxFamilyIncome: 250000,
      },
    });
    const incompleteProfile: UserQualificationProfile = {
      educationLevel: "graduate",
    };

    const result = evaluateEligibility(opp, incompleteProfile);
    expect(result.overallStatus).toBe("potentially_eligible");
    expect(result.missingFields).toContain("Date of Birth");
    expect(result.missingFields).toContain("Annual Family Income");
  });

  it("enforces state domicile restrictions accurately", () => {
    const opp = makeOpportunity({
      isNational: false,
      stateCode: "IN-BR",
      eligibilityRules: {
        domicileRequired: true,
        eligibleStates: ["IN-BR"],
        minEducationLevel: "12th",
      },
    });

    expect(
      evaluateEligibility(opp, { educationLevel: "12th", stateCode: "IN-UP" }).overallStatus
    ).toBe("not_eligible");

    expect(
      evaluateEligibility(opp, {
        educationLevel: "12th",
        stateCode: "IN-BR",
        isDomicileVerified: true,
      }).overallStatus
    ).toBe("eligible");
  });

  it("calculates profile completion percentage", () => {
    expect(calculateProfileCompletion(null)).toBe(0);
    expect(
      calculateProfileCompletion({
        dateOfBirth: "2002-01-01",
        stateCode: "IN-UP",
        educationLevel: "graduate",
        category: "General",
        gender: "Male",
      })
    ).toBe(50);
  });
});
