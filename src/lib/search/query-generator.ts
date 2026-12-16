import {
  EDUCATION_LEVELS,
  INDIAN_STATES_AND_UTS,
  findRegionByCodeOrSlug,
} from "@/lib/constants/india";
import type { UserQualificationProfile } from "@/types/domain";

export interface GeneratedSearchQuery {
  query: string;
  intent:
    | "central_jobs"
    | "state_jobs"
    | "psu_institutional"
    | "apprenticeships"
    | "scholarships_fellowships"
    | "schemes"
    | "general_discovery";
  stateCode?: string;
}

/**
 * Generates multi-category search queries dynamically from a user qualification profile.
 * Never restricts queries to a fixed list of portals or states.
 */
export function generateProfileSearchQueries(
  profile: UserQualificationProfile
): GeneratedSearchQuery[] {
  const eduMeta = EDUCATION_LEVELS.find((e) => e.value === profile.educationLevel);
  const eduLabel =
    profile.educationLevel === "graduate"
      ? "graduate"
      : profile.educationLevel === "postgraduate"
        ? "post graduate"
        : profile.educationLevel === "12th"
          ? "12th pass"
          : profile.educationLevel === "10th"
            ? "10th pass"
            : eduMeta?.label ?? "government";

  const region = findRegionByCodeOrSlug(profile.stateCode);
  const stateName = region && region.code !== "IN" ? region.name : undefined;
  const degreeOrStream =
    profile.degree && profile.stream && profile.stream.toLowerCase() !== "any"
      ? `${profile.degree} ${profile.stream}`
      : profile.degree || (profile.stream && profile.stream.toLowerCase() !== "any" ? profile.stream : "");

  const queries: GeneratedSearchQuery[] = [
    {
      query: `${eduLabel} government jobs recruitment India official notification site:gov.in OR site:nic.in`,
      intent: "central_jobs",
    },
    {
      query: `central government ${eduLabel} ${degreeOrStream} vacancies notification site:gov.in`,
      intent: "central_jobs",
    },
    {
      query: `${eduLabel} public sector undertaking PSU university recruitment India site:ac.in OR site:gov.in`,
      intent: "psu_institutional",
    },
    {
      query: `government apprenticeship NATS NAPS ${eduLabel} India site:gov.in`,
      intent: "apprenticeships",
    },
    {
      query: `${eduLabel} government scholarships fellowships India NSP site:gov.in`,
      intent: "scholarships_fellowships",
    },
    {
      query: `government welfare schemes ${profile.category ?? ""} ${profile.gender ?? ""} India site:gov.in`,
      intent: "schemes",
    },
  ];

  if (stateName && region) {
    queries.push(
      {
        query: `${stateName} state government ${eduLabel} recruitment vacancy site:gov.in OR site:nic.in`,
        intent: "state_jobs",
        stateCode: region.code,
      },
      {
        query: `${stateName} government schemes scholarships ${eduLabel} site:gov.in OR site:nic.in`,
        intent: "schemes",
        stateCode: region.code,
      }
    );
  }

  return queries.map((q) => ({
    ...q,
    query: q.query.replace(/\s+/g, " ").trim(),
  }));
}

/**
 * Generates nationwide autonomous discovery queries rotating across Central Ministries,
 * all 28 States, all 8 Union Territories, Universities, Scholarships, Schemes, and Apprenticeships.
 */
export function generateNationwideDiscoverySweep(
  offset = 0,
  batchSize = 12
): { query: string; stateCode?: string; categoryHint: string }[] {
  const pool: { query: string; stateCode?: string; categoryHint: string }[] = [
    { query: "UPSC SSC RRB IBPS recruitment notification site:gov.in", stateCode: "IN", categoryHint: "job" },
    { query: "central government ministry vacancies recruitment 2026 site:gov.in", stateCode: "IN", categoryHint: "job" },
    { query: "national scholarship portal NSP government scholarship site:gov.in", stateCode: "IN", categoryHint: "scholarship" },
    { query: "myscheme central government welfare scheme notification site:gov.in", stateCode: "IN", categoryHint: "scheme" },
    { query: "NATS NAPS government apprenticeship portal recruitment site:gov.in", stateCode: "IN", categoryHint: "apprenticeship" },
    { query: "CSIR DST ICMR DBT JRF SRF fellowship notification site:gov.in OR site:ac.in", stateCode: "IN", categoryHint: "fellowship" },
    { query: "central university IIT NIT recruitment project associate JRF site:ac.in", stateCode: "IN", categoryHint: "fellowship" },
    { query: "public sector undertaking PSU recruitment notification India site:gov.in OR site:co.in", stateCode: "IN", categoryHint: "job" },
  ];

  for (const region of INDIAN_STATES_AND_UTS) {
    if (region.code === "IN") continue;
    pool.push(
      {
        query: `${region.name} PSC government recruitment vacancy notification site:gov.in OR site:nic.in`,
        stateCode: region.code,
        categoryHint: "job",
      },
      {
        query: `${region.name} government scholarship scheme portal notification site:gov.in OR site:nic.in`,
        stateCode: region.code,
        categoryHint: "scheme",
      }
    );
  }

  const results: { query: string; stateCode?: string; categoryHint: string }[] = [];
  for (let i = 0; i < Math.min(batchSize, pool.length); i++) {
    results.push(pool[(offset + i) % pool.length]);
  }
  return results;
}
