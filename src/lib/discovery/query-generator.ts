import { INDIAN_STATES_AND_UTS } from "@/lib/constants/india";
import type { OpportunityType } from "@/types/domain";

export interface DiscoverySweepQuery {
  query: string;
  stateCode: string;
  categoryHint: OpportunityType;
  priority: number;
}

const CORE_RECENT_QUERIES: Omit<DiscoverySweepQuery, "priority">[] = [
  {
    query: "UPSC latest recruitment notification 2026 apply online site:upsc.gov.in",
    stateCode: "IN",
    categoryHint: "job",
  },
  {
    query: "SSC Staff Selection Commission recruitment notification 2026 site:ssc.gov.in",
    stateCode: "IN",
    categoryHint: "job",
  },
  {
    query: "Railway Recruitment Board RRB CEN notification 2026 site:gov.in",
    stateCode: "IN",
    categoryHint: "job",
  },
  {
    query: "IBPS banking PSU public sector recruitment notification 2026 site:ibps.in OR site:gov.in",
    stateCode: "IN",
    categoryHint: "job",
  },
  {
    query: "National Scholarship Portal NSP active scholarships 2026 site:scholarships.gov.in",
    stateCode: "IN",
    categoryHint: "scholarship",
  },
  {
    query: "MyScheme central government welfare schemes notification site:myscheme.gov.in OR site:gov.in",
    stateCode: "IN",
    categoryHint: "scheme",
  },
  {
    query: "NATS NAPS government apprenticeship training notification 2026 site:gov.in",
    stateCode: "IN",
    categoryHint: "apprenticeship",
  },
  {
    query: "CSIR DST DBT ICMR JRF SRF fellowship internship 2026 site:gov.in OR site:ac.in",
    stateCode: "IN",
    categoryHint: "fellowship",
  },
  {
    query: "central government ministry internship admission training notification 2026 site:gov.in",
    stateCode: "IN",
    categoryHint: "training",
  },
];

/**
 * Generates System A background discovery queries rotating across Central Government,
 * all 28 States, all 8 Union Territories, and every opportunity category.
 * Zero fixed limits on states, departments, or categories.
 */
export function generateSystemADiscoveryQueries(params: {
  offset?: number;
  batchSize?: number;
  prioritizeRecent?: boolean;
} = {}): DiscoverySweepQuery[] {
  const { offset = 0, batchSize = 10, prioritizeRecent = true } = params;
  const yearTag = prioritizeRecent ? "2026 latest active" : "";

  const pool: DiscoverySweepQuery[] = CORE_RECENT_QUERIES.map((q, idx) => ({
    ...q,
    priority: 100 - idx,
  }));

  for (const region of INDIAN_STATES_AND_UTS) {
    if (region.code === "IN") continue;
    pool.push(
      {
        query: `${region.name} government recruitment notification ${yearTag} site:gov.in OR site:nic.in`.trim(),
        stateCode: region.code,
        categoryHint: "job",
        priority: 80,
      },
      {
        query: `${region.name} scholarship welfare scheme portal ${yearTag} site:gov.in OR site:nic.in`.trim(),
        stateCode: region.code,
        categoryHint: "scheme",
        priority: 75,
      },
      {
        query: `${region.name} apprenticeship university fellowship admission ${yearTag} site:gov.in OR site:ac.in`.trim(),
        stateCode: region.code,
        categoryHint: "apprenticeship",
        priority: 70,
      }
    );
  }

  const selected: DiscoverySweepQuery[] = [];
  const count = Math.min(batchSize, pool.length);
  for (let i = 0; i < count; i++) {
    selected.push(pool[(offset + i) % pool.length]);
  }
  return selected;
}
