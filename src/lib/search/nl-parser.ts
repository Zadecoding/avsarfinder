import {
  EDUCATION_LEVELS,
  INDIAN_STATES_AND_UTS,
  SOCIAL_CATEGORIES,
} from "@/lib/constants/india";
import type {
  EducationLevel,
  OpportunityType,
  SearchFilterState,
  SocialCategory,
} from "@/types/domain";

const TYPE_KEYWORD_MAP: { type: OpportunityType; patterns: RegExp[] }[] = [
  {
    type: "job",
    patterns: [/\bjobs?\b/i, /\bvacanc(y|ies)\b/i, /\brecruitment\b/i, /\bbharti\b/i, /\bposts?\b/i, /\bemployment\b/i],
  },
  {
    type: "scholarship",
    patterns: [/\bscholarships?\b/i, /\bchhatravritti\b/i, /\bstipend\b/i, /\bfee\s*reimbursement\b/i],
  },
  {
    type: "scheme",
    patterns: [/\bschemes?\b/i, /\byojana\b/i, /\bwelfare\b/i, /\bsubsidy\b/i, /\bpension\b/i],
  },
  {
    type: "apprenticeship",
    patterns: [/\bapprenticeships?\b/i, /\bnats\b/i, /\bnaps\b/i, /\btrainee\b/i],
  },
  {
    type: "fellowship",
    patterns: [/\bfellowships?\b/i, /\bjrf\b/i, /\bsrf\b/i, /\bpostdoc\b/i, /\bphd\b/i],
  },
  {
    type: "admission",
    patterns: [/\badmissions?\b/i, /\bentrance\b/i, /\bexam(ination)?s?\b/i],
  },
  {
    type: "grant",
    patterns: [/\bgrants?\b/i, /\bfunding\b/i, /\bresearch\s+grant\b/i],
  },
  {
    type: "training",
    patterns: [/\btraining\b/i, /\bskill\b/i, /\bcertification\b/i, /\bpmkvy\b/i],
  },
];

const STOP_WORDS = new Set([
  "show",
  "me",
  "all",
  "find",
  "search",
  "get",
  "list",
  "government",
  "govt",
  "india",
  "indian",
  "opportunities",
  "opportunity",
  "available",
  "for",
  "a",
  "an",
  "the",
  "in",
  "from",
  "of",
  "where",
  "with",
  "eligible",
  "students",
  "student",
  "pass",
  "passed",
  "accepted",
  "is",
  "are",
  "and",
  "or",
  "please",
]);

/**
 * Deterministically parses natural language queries such as:
 * "Show me all government opportunities available for a 12th pass student in Bihar"
 * into structured search filters without requiring an external LLM call.
 */
export function parseNaturalLanguageSearch(rawQuery: string): SearchFilterState & {
  anyDegreeAccepted: boolean;
  detectedHighlights: string[];
} {
  const query = rawQuery.trim();
  const lower = query.toLowerCase();
  const detectedHighlights: string[] = [];

  // 1. Detect State / UT
  let stateCode: string | undefined;
  for (const region of INDIAN_STATES_AND_UTS) {
    if (region.code === "IN") continue;
    const regionLower = region.name.toLowerCase();
    // Handle common short names like Delhi, Jammu, Andaman
    const shortName = regionLower.split("(")[0].trim();
    if (lower.includes(regionLower) || (shortName.length >= 4 && new RegExp(`\\b${shortName}\\b`, "i").test(lower))) {
      stateCode = region.code;
      detectedHighlights.push(`State: ${region.name}`);
      break;
    }
  }

  // 2. Detect Education Level
  let educationLevel: EducationLevel | undefined;
  for (const level of [...EDUCATION_LEVELS].reverse()) {
    const allTerms = [level.value, ...level.aliases];
    if (allTerms.some((term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower))) {
      educationLevel = level.value;
      detectedHighlights.push(`Qualification: ${level.label}`);
      break;
    }
  }

  // 3. Detect Opportunity Types
  const opportunityTypes: OpportunityType[] = [];
  for (const entry of TYPE_KEYWORD_MAP) {
    if (entry.patterns.some((re) => re.test(lower))) {
      opportunityTypes.push(entry.type);
    }
  }
  if (opportunityTypes.length > 0) {
    detectedHighlights.push(`Types: ${opportunityTypes.join(", ")}`);
  }

  // 4. Detect Social Category
  let category: SocialCategory | undefined;
  for (const cat of SOCIAL_CATEGORIES) {
    if (new RegExp(`\\b${cat}\\b`, "i").test(lower)) {
      category = cat;
      detectedHighlights.push(`Category: ${cat}`);
      break;
    }
  }

  // 5. Detect Age (e.g., "age 22", "22 years old")
  let age: number | undefined;
  const ageMatch = lower.match(/(?:\bage\s*(?:is|of|:)?\s*(\d{2})\b|\b(\d{2})\s*(?:years?|yrs?)\s*(?:old)?\b)/i);
  if (ageMatch) {
    const parsedAge = Number(ageMatch[1] || ageMatch[2]);
    if (parsedAge >= 14 && parsedAge <= 75) {
      age = parsedAge;
      detectedHighlights.push(`Age: ${age}`);
    }
  }

  // 6. Detect "any graduation degree" / "any stream"
  const anyDegreeAccepted = /\bany\s+(graduat(e|ion)|degree|stream|discipline)\b/i.test(lower);
  if (anyDegreeAccepted) {
    detectedHighlights.push("Any degree accepted");
    if (!educationLevel) {
      educationLevel = "graduate";
    }
  }

  // 7. Build clean residual keywords for full-text search
  const tokens = query
    .replace(/[^\w\s+-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t.toLowerCase()));

  return {
    query: tokens.join(" "),
    stateCode,
    educationLevel,
    opportunityTypes: opportunityTypes.length > 0 ? opportunityTypes : undefined,
    category,
    age,
    anyDegreeAccepted,
    detectedHighlights,
  };
}
