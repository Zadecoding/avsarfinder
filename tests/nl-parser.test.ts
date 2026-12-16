import { describe, expect, it } from "vitest";
import { parseNaturalLanguageSearch } from "@/lib/search/nl-parser";
import {
  generateNationwideDiscoverySweep,
  generateProfileSearchQueries,
} from "@/lib/search/query-generator";

describe("Natural Language Search Parser & Query Generator", () => {
  it("parses 12th pass student in Bihar query", () => {
    const res = parseNaturalLanguageSearch(
      "Show me all government opportunities available for a 12th pass student in Bihar."
    );
    expect(res.educationLevel).toBe("12th");
    expect(res.stateCode).toBe("IN-BR");
  });

  it("parses scholarships for graduates from Uttar Pradesh", () => {
    const res = parseNaturalLanguageSearch(
      "Find scholarships for graduates from Uttar Pradesh."
    );
    expect(res.educationLevel).toBe("graduate");
    expect(res.stateCode).toBe("IN-UP");
    expect(res.opportunityTypes).toContain("scholarship");
  });

  it("parses government schemes for eligible students", () => {
    const res = parseNaturalLanguageSearch(
      "Find all government schemes for eligible students."
    );
    expect(res.opportunityTypes).toContain("scheme");
  });

  it("parses government jobs where any graduation degree is accepted", () => {
    const res = parseNaturalLanguageSearch(
      "Show government jobs where any graduation degree is accepted."
    );
    expect(res.opportunityTypes).toContain("job");
    expect(res.educationLevel).toBe("graduate");
    expect(res.anyDegreeAccepted).toBe(true);
  });

  it("generates multi-category profile queries including state and central", () => {
    const queries = generateProfileSearchQueries({
      educationLevel: "graduate",
      stream: "Any",
      stateCode: "IN-UP",
      category: "General",
    });
    expect(queries.length).toBeGreaterThanOrEqual(7);
    expect(queries.some((q) => q.stateCode === "IN-UP")).toBe(true);
    expect(queries.some((q) => q.intent === "apprenticeships")).toBe(true);
    expect(queries.some((q) => q.intent === "scholarships_fellowships")).toBe(true);
  });

  it("rotates nationwide discovery across all Indian states and UTs without fixed portal caps", () => {
    const sweep1 = generateNationwideDiscoverySweep(0, 20);
    const sweep2 = generateNationwideDiscoverySweep(20, 20);
    expect(sweep1).toHaveLength(20);
    expect(sweep2).toHaveLength(20);
    expect(sweep1[0].query).not.toBe(sweep2[0].query);
  });
});
