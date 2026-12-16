import { extractText } from "unpdf";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import { safeFetch } from "@/lib/security/url-validator";
import type { EducationLevel, EligibilityRules, OpportunityType } from "@/types/domain";

export interface ExtractedPdfSignals {
  text: string;
  pageCount: number;
  language: "en" | "hi" | "bilingual";
  eligibilityHints: Partial<EligibilityRules>;
  detectedDeadline?: string;
  vacanciesCount?: number;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

export function extractDateCandidate(text: string): string | undefined {
  // Look near deadline phrases first
  const deadlineContext = text.match(
    /(?:last\s*date|closing\s*date|apply\s*(?:before|by|till|upto)|submission\s*deadline|अंतिम\s*तिथि)[^.\n]{0,80}?(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i
  );
  const rawDate = deadlineContext?.[1];
  if (!rawDate) return undefined;

  const numeric = rawDate.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (numeric) {
    const day = numeric[1].padStart(2, "0");
    const month = numeric[2].padStart(2, "0");
    const year = numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3];
    const iso = `${year}-${month}-${day}`;
    if (!Number.isNaN(Date.parse(iso))) return iso;
  }

  const named = rawDate.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (named) {
    const day = named[1].padStart(2, "0");
    const month = MONTH_MAP[named[2].toLowerCase()];
    const year = named[3];
    if (month) {
      const iso = `${year}-${month}-${day}`;
      if (!Number.isNaN(Date.parse(iso))) return iso;
    }
  }
  return undefined;
}

export function extractEligibilityHintsFromText(rawText: string): {
  hints: Partial<EligibilityRules>;
  detectedDeadline?: string;
  vacanciesCount?: number;
  language: "en" | "hi" | "bilingual";
} {
  const text = sanitizeUntrustedText(rawText, 30000);
  const hasHindi = /[\u0900-\u097F]/.test(text);
  const hasEnglish = /[A-Za-z]{4,}/.test(text);
  const language: "en" | "hi" | "bilingual" =
    hasHindi && hasEnglish ? "bilingual" : hasHindi ? "hi" : "en";

  const hints: Partial<EligibilityRules> = {};

  // Age range patterns
  const ageRangeMatch = text.match(
    /(?:age\s*(?:limit)?\s*[:\-]?\s*|between\s*)(\d{2})\s*(?:to|-|–|and)\s*(\d{2})\s*years?/i
  );
  if (ageRangeMatch) {
    const minA = Number(ageRangeMatch[1]);
    const maxA = Number(ageRangeMatch[2]);
    if (minA >= 14 && maxA <= 75 && minA <= maxA) {
      hints.minAge = minA;
      hints.maxAge = maxA;
    }
  } else {
    const maxAgeMatch = text.match(/(?:maximum|upper)\s*age\s*(?:limit)?\s*[:\-]?\s*(\d{2})\s*years?/i);
    if (maxAgeMatch) {
      const maxA = Number(maxAgeMatch[1]);
      if (maxA >= 18 && maxA <= 75) hints.maxAge = maxA;
    }
  }

  // Category age relaxations (only if explicitly written)
  const relaxation: Record<string, number> = {};
  const obcRelax = text.match(/OBC[^.\n]{0,40}?(\d{1,2})\s*years?\s*(?:relaxation)?/i);
  const scstRelax = text.match(/SC\s*\/\s*ST[^.\n]{0,40}?(\d{1,2})\s*years?\s*(?:relaxation)?/i);
  if (obcRelax) relaxation.OBC = Number(obcRelax[1]);
  if (scstRelax) {
    relaxation.SC = Number(scstRelax[1]);
    relaxation.ST = Number(scstRelax[1]);
  }
  if (Object.keys(relaxation).length > 0) {
    hints.ageRelaxationRules = relaxation;
  }

  // Education level detection
  const eduLevels: EducationLevel[] = [];
  if (/\b(?:post\s*graduate|master'?s?\s*degree|m\.?sc|m\.?tech|m\.?a\.?|mba)\b/i.test(text)) {
    eduLevels.push("postgraduate");
  }
  if (/\b(?:bachelor'?s?\s*degree|graduation|graduate|b\.?tech|b\.?e\.?|b\.?sc|b\.?a\.?|b\.?com)\b/i.test(text)) {
    eduLevels.push("graduate");
  }
  if (/\b(?:diploma|polytechnic)\b/i.test(text)) eduLevels.push("diploma");
  if (/\b(?:iti|ncvt|scvt)\b/i.test(text)) eduLevels.push("iti");
  if (/\b(?:12th|10\+2|intermediate|senior\s*secondary|hsc)\b/i.test(text)) eduLevels.push("12th");
  if (/\b(?:10th|matriculation|sslc|high\s*school)\b/i.test(text)) eduLevels.push("10th");

  if (eduLevels.length > 0) {
    hints.acceptedEducationLevels = eduLevels;
    // Lowest listed tier as minEducationLevel
    hints.minEducationLevel = eduLevels[eduLevels.length - 1];
  }

  // Income ceiling
  const incomeMatch = text.match(
    /(?:annual\s*family\s*income|family\s*income)[^.\n]{0,50}?(?:rs\.?|inr|₹)\s*([\d,]+)\s*(lakh|lac)?/i
  );
  if (incomeMatch) {
    const rawNum = Number(incomeMatch[1].replace(/,/g, ""));
    if (!Number.isNaN(rawNum) && rawNum > 0) {
      hints.maxFamilyIncome = incomeMatch[2] ? rawNum * 100000 : rawNum;
    }
  }

  // Vacancies count
  const vacMatch = text.match(/(?:total\s*)?(?:vacancies|posts)\s*[:\-]?\s*(\d{1,6})/i);
  const vacanciesCount = vacMatch ? Number(vacMatch[1]) : undefined;

  const detectedDeadline = extractDateCandidate(text);
  if (text.length > 0) {
    hints.ruleSourceExcerpt = text.slice(0, 600);
    hints.confidenceScore = Object.keys(hints).length > 1 ? 65 : 25;
  }

  return { hints, detectedDeadline, vacanciesCount, language };
}

export async function extractPdfFromUrl(pdfUrl: string): Promise<ExtractedPdfSignals | null> {
  const fetched = await safeFetch(pdfUrl, {
    timeoutMs: 20000,
    maxBytes: 10 * 1024 * 1024,
  });
  if (!fetched.ok || !fetched.buffer) {
    return null;
  }

  try {
    const data = new Uint8Array(fetched.buffer);
    const result = await extractText(data, { mergePages: true });
    const rawText = Array.isArray(result.text) ? result.text.join("\n") : result.text;
    const cleanText = sanitizeUntrustedText(rawText, 30000);
    const { hints, detectedDeadline, vacanciesCount, language } =
      extractEligibilityHintsFromText(cleanText);

    return {
      text: cleanText,
      pageCount: result.totalPages ?? 1,
      language,
      eligibilityHints: hints,
      detectedDeadline,
      vacanciesCount,
    };
  } catch {
    return null;
  }
}

export function inferOpportunityType(title: string, text = ""): OpportunityType {
  const combined = `${title} ${text}`.toLowerCase();
  if (/\b(apprenticeships?|nats|naps|apprentice)\b/.test(combined)) return "apprenticeship";
  if (/\b(scholarships?|chhatravritti|fee\s*reimbursement|freeship)\b/.test(combined)) return "scholarship";
  if (/\b(fellowships?|jrf|srf|postdoc|doctoral\s*research)\b/.test(combined)) return "fellowship";
  if (/\b(research\s*grants?|project\s*grants?|grant-in-aid|grants?)\b/.test(combined)) return "grant";
  if (/\b(yojana|schemes?|mission|welfare|subsidy|pension|awas)\b/.test(combined)) return "scheme";
  if (/\b(admissions?|entrance\s*exams?|counselling|seat\s*allotment)\b/.test(combined)) return "admission";
  if (/\b(skill\s*training|certification\s*programmes?|internships?|pmkvy)\b/.test(combined)) return "training";
  if (/\b(recruitments?|vacanc(?:y|ies)|bharti|post\s*of|advt|notifications?|walk-in|employment|jobs?)\b/.test(combined)) return "job";
  return "other";
}
