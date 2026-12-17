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

const STATE_RECRUITMENT_DOMAINS: Record<string, string[]> = {
  "IN-UP": ["uppsc.up.nic.in", "upsssc.gov.in", "uppbpb.gov.in", "scholarship.up.gov.in"],
  "IN-BR": ["bpsc.bih.nic.in", "bssc.bihar.gov.in", "csbc.bih.nic.in", "pmsonline.bih.nic.in"],
  "IN-RJ": ["rpsc.rajasthan.gov.in", "rsmssb.rajasthan.gov.in", "sje.rajasthan.gov.in"],
  "IN-MP": ["mppsc.mp.gov.in", "esb.mp.gov.in", "scholarshipportal.mp.nic.in"],
  "IN-MH": ["mpsc.gov.in", "mahadbt.maharashtra.gov.in"],
  "IN-GJ": ["gpsc.gujarat.gov.in", "ojas.gujarat.gov.in", "digitalgujarat.gov.in"],
  "IN-HR": ["hssc.gov.in", "hpsc.gov.in", "haryanascbc.gov.in"],
  "IN-PB": ["ppsc.gov.in", "sssb.punjab.gov.in"],
  "IN-UK": ["ukpsc.gov.in", "sssc.uk.gov.in"],
  "IN-JH": ["jssc.nic.in", "jpsc.gov.in", "ekalyan.cgg.gov.in"],
  "IN-WB": ["wbpsc.gov.in", "wbprb.gov.in", "svmcm.wbhed.gov.in"],
  "IN-TN": ["tnpsc.gov.in", "tnusrb.tn.gov.in"],
  "IN-KL": ["keralapsc.gov.in", "dcescholarship.kerala.gov.in"],
  "IN-KA": ["kpsc.kar.nic.in", "kea.kar.nic.in", "ssp.postmatric.karnataka.gov.in"],
  "IN-TG": ["tspsc.gov.in", "telanganaepass.cgg.gov.in"],
  "IN-AP": ["psc.ap.gov.in", "jnanabhumi.ap.gov.in"],
  "IN-OD": ["opsc.gov.in", "ossc.gov.in", "scholarship.odisha.gov.in"],
  "IN-AS": ["apsc.nic.in", "slprbassam.in"],
  "IN-DL": ["dsssb.delhi.gov.in", "edudel.nic.in"],
};

const NOISE_EXCLUSIONS = '-tender -"acts and rules" -judgment -"supreme court" -gazette -login';

export function getStateSiteClause(stateCode?: string | null): string {
  if (!stateCode || stateCode === "IN") return "";
  const domains = STATE_RECRUITMENT_DOMAINS[stateCode.toUpperCase()];
  if (!domains || domains.length === 0) {
    return "site:gov.in OR site:nic.in";
  }
  return domains.map((d) => `site:${d}`).join(" OR ") + " OR site:gov.in";
}

/**
 * Generates multi-category, high-signal search queries dynamically from a user
 * qualification profile, targeting real recruitment, scholarship, and scheme portals.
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
      query: `${eduLabel} recruitment vacancy apply online advertisement ${NOISE_EXCLUSIONS} (site:ssc.gov.in OR site:upsc.gov.in OR site:ibps.in OR site:rrbcdg.gov.in OR site:ncs.gov.in OR site:employmentnews.gov.in)`,
      intent: "central_jobs",
    },
    {
      query: `central government ${eduLabel} ${degreeOrStream} recruitment notification apply online ${NOISE_EXCLUSIONS} (site:drdo.gov.in OR site:isro.gov.in OR site:nta.ac.in OR site:gov.in)`,
      intent: "central_jobs",
    },
    {
      query: `${eduLabel} PSU university recruitment vacancy notification apply ${NOISE_EXCLUSIONS} (site:ac.in OR site:gov.in)`,
      intent: "psu_institutional",
    },
    {
      query: `apprenticeship NATS NAPS ${eduLabel} apply online notification ${NOISE_EXCLUSIONS} (site:apprenticeshipindia.gov.in OR site:nats.education.gov.in OR site:gov.in)`,
      intent: "apprenticeships",
    },
    {
      query: `${eduLabel} scholarship fellowship apply online eligibility last date ${NOISE_EXCLUSIONS} (site:scholarships.gov.in OR site:ugc.ac.in OR site:aicte-india.org OR site:csirhrdg.res.in OR site:gov.in)`,
      intent: "scholarships_fellowships",
    },
    {
      query: `government welfare scheme yojana ${profile.category ?? ""} ${profile.gender ?? ""} eligibility benefits apply ${NOISE_EXCLUSIONS} (site:myscheme.gov.in OR site:gov.in)`,
      intent: "schemes",
    },
  ];

  if (stateName && region) {
    const stateSites = getStateSiteClause(region.code);
    queries.push(
      {
        query: `${stateName} PSC recruitment vacancy ${eduLabel} apply online advertisement ${NOISE_EXCLUSIONS} (${stateSites})`,
        intent: "state_jobs",
        stateCode: region.code,
      },
      {
        query: `${stateName} scholarship yojana scheme ${eduLabel} eligibility apply online ${NOISE_EXCLUSIONS} (${stateSites} OR site:myscheme.gov.in OR site:scholarships.gov.in)`,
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
    { query: `UPSC SSC RRB IBPS recruitment notification apply online ${NOISE_EXCLUSIONS} site:gov.in`, stateCode: "IN", categoryHint: "job" },
    { query: `central government ministry vacancies recruitment 2026 apply ${NOISE_EXCLUSIONS} site:gov.in`, stateCode: "IN", categoryHint: "job" },
    { query: `national scholarship portal NSP scholarship apply online ${NOISE_EXCLUSIONS} site:scholarships.gov.in OR site:gov.in`, stateCode: "IN", categoryHint: "scholarship" },
    { query: `myscheme central government welfare scheme eligibility apply ${NOISE_EXCLUSIONS} site:myscheme.gov.in OR site:gov.in`, stateCode: "IN", categoryHint: "scheme" },
    { query: `NATS NAPS government apprenticeship notification apply ${NOISE_EXCLUSIONS} site:apprenticeshipindia.gov.in OR site:gov.in`, stateCode: "IN", categoryHint: "apprenticeship" },
    { query: `CSIR DST ICMR DBT JRF SRF fellowship notification ${NOISE_EXCLUSIONS} site:gov.in OR site:ac.in`, stateCode: "IN", categoryHint: "fellowship" },
    { query: `central university IIT NIT recruitment project associate JRF ${NOISE_EXCLUSIONS} site:ac.in`, stateCode: "IN", categoryHint: "fellowship" },
    { query: `public sector undertaking PSU recruitment notification India ${NOISE_EXCLUSIONS} site:gov.in OR site:co.in`, stateCode: "IN", categoryHint: "job" },
  ];

  for (const region of INDIAN_STATES_AND_UTS) {
    if (region.code === "IN") continue;
    pool.push(
      {
        query: `${region.name} PSC government recruitment vacancy notification apply ${NOISE_EXCLUSIONS} site:gov.in OR site:nic.in`,
        stateCode: region.code,
        categoryHint: "job",
      },
      {
        query: `${region.name} government scholarship scheme portal eligibility ${NOISE_EXCLUSIONS} site:gov.in OR site:nic.in`,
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
