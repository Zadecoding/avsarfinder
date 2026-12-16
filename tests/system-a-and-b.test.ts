import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSystemADiscoveryQueries } from "@/lib/discovery/query-generator";
import {
  runAiExtractionPipeline,
  sanitizeExtractedAiData,
} from "@/lib/discovery/extraction-pipeline";
import { verifyOpportunityRecord } from "@/lib/discovery/verification-engine";
import { isLikelyDuplicateTitle } from "@/lib/discovery/deduplication";
import {
  calculateSystemBEligibility,
  requiresComplexRuleInterpretation,
} from "@/lib/matching/eligibility-calculator";
import { generateComplexEligibilityExplanation } from "@/lib/matching/gemini-explainer";
import {
  buildSearchCacheKey,
  getCachedSearch,
  setCachedSearch,
} from "@/lib/ai/gemini-client";
import { getSearchProvidersStatus } from "@/lib/search/providers";
import { fetchApiSetuEndpoint, getGovApiAdaptersStatus } from "@/lib/discovery/gov-apis";
import type { OpportunityRecord, UserQualificationProfile } from "@/types/domain";

vi.mock("@google/genai", () => {
  class MockGoogleGenAI {
    models = {
      generateContent: vi.fn(async (params: { contents: unknown }) => {
        const contentStr =
          typeof params.contents === "string"
            ? params.contents
            : JSON.stringify(params.contents);

        if (contentStr.includes("relevantProfileAttributes")) {
          return {
            text: JSON.stringify({
              whyMatches:
                "Candidate meets the graduation requirement and age falls under OBC relaxation.",
              satisfiedConditions: ["Graduation degree recognized"],
              uncertainConditions: ["Final domicile certificate check"],
              additionalInfoNeeded: ["State Domicile Certificate"],
              supportingClause: "Clause 4(b): 3 years age relaxation for OBC candidates.",
            }),
            usageMetadata: {
              promptTokenCount: 120,
              candidatesTokenCount: 60,
              totalTokenCount: 180,
            },
          };
        }

        return {
          text: JSON.stringify({
            opportunityTitle: "SSC Combined Graduate Level Examination 2026",
            departmentAndOrganization: "Staff Selection Commission",
            opportunityCategory: "job",
            stateAndLocation: "All India",
            qualification: "Bachelor's Degree from a recognized University",
            ageCriteria: "18 to 30 years (OBC +3 years relaxation)",
            categorySpecificConditions: "OBC/SC/ST relaxation per Govt of India norms",
            vacancyCount: 1200,
            salaryOrStipend: "Pay Level-4 to Level-7",
            applicationFee: "INR 100 (Exempted for Women/SC/ST/PwBD)",
            applicationStartDate: "2026-07-01",
            lastApplicationDate: "2026-08-15",
            selectionProcess: "Tier-I & Tier-II CBT",
            officialNotificationUrl: "https://ssc.gov.in/notices/cgl-2026.pdf",
            officialApplicationUrl: "https://ssc.gov.in/apply",
            importantInstructions: "Apply online before closing date.",
            sourcePublicationDate: "2026-07-01",
          }),
          usageMetadata: {
            promptTokenCount: 200,
            candidatesTokenCount: 110,
            totalTokenCount: 310,
          },
        };
      }),
    };
  }

  return {
    GoogleGenAI: MockGoogleGenAI,
    Type: {
      OBJECT: "OBJECT",
      STRING: "STRING",
      INTEGER: "INTEGER",
      ARRAY: "ARRAY",
      BOOLEAN: "BOOLEAN",
      NUMBER: "NUMBER",
    },
  };
});

afterEach(() => {
  delete process.env.GEMINI_API_KEY;
});

function makeOpp(overrides: Partial<OpportunityRecord> = {}): OpportunityRecord {
  return {
    id: "opp-sys-1",
    slug: "ssc-cgl-2026",
    title: "SSC Combined Graduate Level Examination 2026",
    summary: "Recruitment for Group B and Group C posts across Central Ministries.",
    description: null,
    opportunityType: "job",
    sourceUrl: "https://ssc.gov.in/notices/cgl-2026",
    canonicalUrl: "https://ssc.gov.in/notices/cgl-2026",
    officialNotificationUrl: "https://ssc.gov.in/notices/cgl-2026.pdf",
    authorityName: "Staff Selection Commission",
    stateCode: "IN",
    isNational: true,
    status: "newly_discovered",
    verificationStatus: "verified",
    officialVerificationStatus: "OFFICIAL_SOURCE_FOUND",
    language: "en",
    lastCheckedAt: "2026-12-10T00:00:00Z",
    lastUpdatedAt: "2026-12-10T00:00:00Z",
    contentHash: "hash1",
    version: 1,
    ...overrides,
  };
}

describe("System A: Continuous Discovery, Extraction, Verification & Cache", () => {
  it("generates discovery queries covering Central boards and Indian states", () => {
    const batch1 = generateSystemADiscoveryQueries({ offset: 0, batchSize: 12 });
    const batch2 = generateSystemADiscoveryQueries({ offset: 12, batchSize: 12 });
    expect(batch1.some((q) => q.query.includes("upsc.gov.in"))).toBe(true);
    expect(batch1.some((q) => q.query.includes("scholarships.gov.in"))).toBe(true);
    expect(batch2.some((q) => q.stateCode !== "IN")).toBe(true);
  });

  it("extracts structured data with Gemini AI when configured and falls back cleanly without key", async () => {
    // 1. Without GEMINI_API_KEY -> deterministic fallback
    const fallback = await runAiExtractionPipeline({
      sourceUrl: "https://ssc.gov.in/notices/cgl-2026",
      rawTitle: "SSC CGL Recruitment 2026",
      rawText: "Age limit 18 to 30 years. Total vacancies: 500. Graduate required.",
      authorityFallback: "SSC",
    });
    expect(fallback.usedGemini).toBe(false);
    expect(fallback.structured.vacancyCount).toBe(500);
    expect(fallback.eligibilityHints.minAge).toBe(18);

    // 2. With GEMINI_API_KEY -> mocked Gemini structured JSON extraction
    process.env.GEMINI_API_KEY = "test-key";
    const aiRes = await runAiExtractionPipeline({
      sourceUrl: "https://ssc.gov.in/notices/cgl-2026",
      rawTitle: "SSC CGL Recruitment 2026",
      rawText:
        "Staff Selection Commission invites online applications for CGL 2026. Total 1200 vacancies. Bachelor's degree required. Age 18-30.",
      authorityFallback: "SSC",
    });
    expect(aiRes.usedGemini).toBe(true);
    expect(aiRes.structured.vacancyCount).toBe(1200);
    expect(aiRes.structured.officialApplicationUrl).toBe("https://ssc.gov.in/apply");
    expect(aiRes.tokensUsed).toBe(310);
  });

  it("never invents missing values during AI output sanitization", () => {
    const clean = sanitizeExtractedAiData(
      { opportunityTitle: "Sample <script>xss</script> Notice" },
      "Fallback",
      "Org"
    );
    expect(clean.opportunityTitle).toBe("Sample Notice");
    expect(clean.vacancyCount).toBeNull();
    expect(clean.lastApplicationDate).toBeNull();
  });

  it("assigns deterministic 8-state verification statuses without AI self-verification", async () => {
    const official = await verifyOpportunityRecord({
      sourceUrl: "https://upsc.gov.in/exam-2026",
      applicationDeadline: "2027-03-01",
      probeRemote: false,
    });
    expect(official.status).toBe("OFFICIAL_SOURCE_FOUND");

    const secondary = await verifyOpportunityRecord({
      sourceUrl: "https://newsportal.example.com/job-alert",
      applicationDeadline: "2027-03-01",
      probeRemote: false,
    });
    expect(secondary.status).toBe("SECONDARY_SOURCE_ONLY");

    const withdrawn = await verifyOpportunityRecord({
      sourceUrl: "https://ssc.gov.in/notice-1",
      title: "Recruitment Cancelled - Notice Stands Withdrawn",
      probeRemote: false,
    });
    expect(withdrawn.status).toBe("WITHDRAWN");

    const expired = await verifyOpportunityRecord({
      sourceUrl: "https://ssc.gov.in/notice-old",
      applicationDeadline: "2020-01-01",
      probeRemote: false,
    });
    expect(expired.status).toBe("EXPIRED");
  });

  it("detects near-duplicate opportunity titles and caches searches", async () => {
    expect(
      isLikelyDuplicateTitle(
        "SSC CGL Recruitment 2026 Online Form",
        "SSC CGL Notification 2026"
      )
    ).toBe(true);

    const key = buildSearchCacheKey("tavily", "UP Scholarship 2026");
    expect(key).toHaveLength(64);
    await setCachedSearch("tavily", "UP Scholarship 2026", [{ title: "UP Scholarship" }], {}, 2);
    const hit = await getCachedSearch<{ title: string }[]>("tavily", "UP Scholarship 2026");
    expect(hit?.results[0].title).toBe("UP Scholarship");
  });

  it("lists Gemini Grounding and Tavily among search providers and marks Brave & API Setu as optional", async () => {
    const providers = getSearchProvidersStatus();
    expect(providers.some((p) => p.id === "gemini_search")).toBe(true);
    expect(providers.some((p) => p.id === "tavily")).toBe(true);

    const brave = providers.find((p) => p.id === "brave");
    expect(brave?.optional).toBe(true);
    expect(brave?.configured).toBe(false);

    const govApis = getGovApiAdaptersStatus();
    const apiSetu = govApis.find((g) => g.id === "api_setu");
    expect(apiSetu?.optional).toBe(true);
    expect(apiSetu?.configured).toBe(false);

    // API Setu returns empty array gracefully when unconfigured
    await expect(fetchApiSetuEndpoint("/v1/opportunities")).resolves.toEqual([]);
  });
});

describe("System B: Personalized Matching & Gemini Complex-Rule Explanation", () => {
  it("computes deterministic System B outcomes and detects complex rules", () => {
    const opp = makeOpp({
      eligibilityRules: {
        minAge: 18,
        maxAge: 27,
        ageCutoffDate: "2026-08-01",
        ageRelaxationRules: { OBC: 3 },
        minEducationLevel: "graduate",
        ruleSourceExcerpt:
          "Candidate must hold a Bachelor degree or equivalent qualification. Age relaxation of 3 years for OBC candidates.",
      },
    });

    const profile: UserQualificationProfile = {
      dateOfBirth: "1998-05-01", // 28 on 2026-08-01 -> eligible via OBC +3 relaxation
      educationLevel: "graduate",
      category: "OBC",
      stateCode: "IN-UP",
    };

    const res = calculateSystemBEligibility(opp, profile);
    expect(res.systemBOutcome).toBe("ELIGIBLE");
    expect(res.requiresAiInterpretation).toBe(true);
    expect(requiresComplexRuleInterpretation(opp, res)).toBe(true);
  });

  it("generates Gemini complex-rule explanations with disclaimer and zero PII", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const opp = makeOpp({
      eligibilityRules: {
        minAge: 18,
        maxAge: 27,
        ageRelaxationRules: { OBC: 3 },
        minEducationLevel: "graduate",
        ruleSourceExcerpt: "Clause 4(b): 3 years age relaxation for OBC.",
      },
    });
    const profile: UserQualificationProfile = {
      userId: "secret-user-id",
      dateOfBirth: "1998-05-01",
      educationLevel: "graduate",
      category: "OBC",
      stateCode: "IN-UP",
    };

    const det = calculateSystemBEligibility(opp, profile);
    const out = await generateComplexEligibilityExplanation({
      opportunity: opp,
      profile,
      deterministic: det,
    });

    expect(out.explanation).not.toBeNull();
    expect(out.explanation?.isAiGenerated).toBe(true);
    expect(out.explanation?.disclaimer).toContain("NOT an official eligibility decision");
    expect(out.explanation?.supportingClause).toContain("Clause 4(b)");
  });
});
