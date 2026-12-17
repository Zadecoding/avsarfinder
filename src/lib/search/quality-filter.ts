import type { EligibilityRules, OpportunityType } from "@/types/domain";

/**
 * Curated official Indian recruitment, scholarship, scheme, fellowship, and
 * apprenticeship domains — used for query targeting, readable authority names,
 * and positive quality ranking (without capping extensible discovery).
 */
export const CURATED_OFFICIAL_AUTHORITIES: Record<string, string> = {
  "upsc.gov.in": "Union Public Service Commission (UPSC)",
  "upsconline.nic.in": "UPSC Online Application Portal",
  "ssc.gov.in": "Staff Selection Commission (SSC)",
  "ssc.nic.in": "Staff Selection Commission (SSC)",
  "ibps.in": "Institute of Banking Personnel Selection (IBPS)",
  "rrbcdg.gov.in": "Railway Recruitment Board (RRB)",
  "indianrailways.gov.in": "Indian Railways Recruitment",
  "ncs.gov.in": "National Career Service (NCS)",
  "employmentnews.gov.in": "Employment News (Govt of India)",
  "scholarships.gov.in": "National Scholarship Portal (NSP)",
  "myscheme.gov.in": "MyScheme National Welfare Portal",
  "apprenticeshipindia.gov.in": "NAPS Apprenticeship India",
  "nats.education.gov.in": "NATS National Apprenticeship Portal",
  "exams.nta.ac.in": "National Testing Agency (NTA)",
  "nta.ac.in": "National Testing Agency (NTA)",
  "ugc.ac.in": "University Grants Commission (UGC)",
  "aicte-india.org": "AICTE Scholarships & Schemes",
  "csirhrdg.res.in": "CSIR Human Resource Development Group",
  "dst.gov.in": "Department of Science & Technology (DST)",
  "icmr.gov.in": "Indian Council of Medical Research (ICMR)",
  "dbtindia.gov.in": "Department of Biotechnology (DBT)",
  "drdo.gov.in": "DRDO Recruitment & Assessment Centre",
  "rac.gov.in": "DRDO Recruitment (RAC)",
  "isro.gov.in": "ISRO Careers & Recruitment",
  "joinindianarmy.nic.in": "Indian Army Recruitment",
  "joinindiannavy.gov.in": "Indian Navy Recruitment",
  "agnipathvayu.cdac.in": "Indian Air Force Recruitment",
  "uppsc.up.nic.in": "Uttar Pradesh PSC (UPPSC)",
  "upsssc.gov.in": "UP Subordinate Services Selection Commission (UPSSSC)",
  "uppbpb.gov.in": "UP Police Recruitment & Promotion Board",
  "scholarship.up.gov.in": "UP Scholarship & Fee Reimbursement Portal",
  "bpsc.bih.nic.in": "Bihar Public Service Commission (BPSC)",
  "bssc.bihar.gov.in": "Bihar SSC (BSSC)",
  "csbc.bih.nic.in": "Central Selection Board of Constable, Bihar",
  "rpsc.rajasthan.gov.in": "Rajasthan PSC (RPSC)",
  "rsmssb.rajasthan.gov.in": "Rajasthan Staff Selection Board (RSSB)",
  "mppsc.mp.gov.in": "Madhya Pradesh PSC (MPPSC)",
  "esb.mp.gov.in": "MP Employees Selection Board",
  "mpsc.gov.in": "Maharashtra PSC (MPSC)",
  "mahadbt.maharashtra.gov.in": "MahaDBT Scholarship Portal",
  "gpsc.gujarat.gov.in": "Gujarat PSC (GPSC)",
  "ojas.gujarat.gov.in": "OJAS Gujarat Recruitment Portal",
  "hssc.gov.in": "Haryana SSC (HSSC)",
  "hpsc.gov.in": "Haryana PSC (HPSC)",
  "ppsc.gov.in": "Punjab PSC (PPSC)",
  "sssb.punjab.gov.in": "Punjab SSSB",
  "ukpsc.gov.in": "Uttarakhand PSC (UKPSC)",
  "sssc.uk.gov.in": "Uttarakhand SSSC",
  "jssc.nic.in": "Jharkhand SSC (JSSC)",
  "jpsc.gov.in": "Jharkhand PSC (JPSC)",
  "wbpsc.gov.in": "West Bengal PSC (WBPSC)",
  "tnpsc.gov.in": "Tamil Nadu PSC (TNPSC)",
  "keralapsc.gov.in": "Kerala PSC",
  "kpsc.kar.nic.in": "Karnataka PSC (KPSC)",
  "tspsc.gov.in": "Telangana PSC (TSPSC)",
  "psc.ap.gov.in": "Andhra Pradesh PSC (APPSC)",
  "opsc.gov.in": "Odisha PSC (OPSC)",
  "ossc.gov.in": "Odisha SSC (OSSC)",
  "apsc.nic.in": "Assam PSC (APSC)",
  "dsssb.delhi.gov.in": "Delhi DSSSB Recruitment",
};

const BLOCKED_NOISE_DOMAINS = [
  "sci.gov.in",
  "ecourts.gov.in",
  "indiacode.nic.in",
  "egazette.gov.in",
  "lawmin.gov.in",
  "legalaffairs.gov.in",
  "sansad.in",
  "loksabha.nic.in",
  "rajyasabha.nic.in",
  "gst.gov.in",
  "incometax.gov.in",
  "censusindia.gov.in",
  "investindia.gov.in",
  "incredibleindia.org",
];

const BLOCKED_SUBDOMAIN_PREFIXES = [
  "invest.",
  "tourism.",
  "court.",
  "ecourts.",
  "judgments.",
  "gazette.",
  "census.",
  "tax.",
  "gst.",
];

const BLOCKED_URL_PATH_PATTERNS = [
  /\/(?:acts|rules|acts-rules|acts-and-rules|act-and-rules|statutes|gazette|judgments?|judgements?|orders?|cause-list|tenders?|e-tenders?|etenders?|rti|citizen-charter|gallery|photo-gallery|video-gallery|contact-us|about-us|who-is-who|directory|sitemap|login|signin|feedback|privacy-policy|terms-and-conditions|faq|faqs)\b/i,
  /^\/?$/i,
];

const GENERIC_TITLES = new Set([
  "notifications",
  "notification",
  "home",
  "index",
  "welcome",
  "government of india",
  "official website",
  "official portal",
  "acts & rules",
  "acts and rules",
  "e-citizen",
  "contact us",
  "about us",
  "downloads",
  "circulars",
  "orders",
  "tenders",
  "press release",
  "youth",
  "directory",
  "portal",
  "sitemap",
  "dashboard",
  "login",
  "sign in",
]);

const NOISE_TITLE_OR_TEXT_PATTERNS = [
  /\b(?:acts?\s*(?:&|and)\s*rules|e-citizen|rules\s+applicable\s+to|gazette\s+of\s+india)\b/i,
  /\b(?:submissions\s+for\s+the\s+state|writ\s+petition|civil\s+appeal|special\s+leave\s+petition|in\s+the\s+supreme\s+court|high\s+court\s+of)\b/i,
  /\b(?:official\s+website\s+of\s+(?:state\s+portal|government\s+of)|skip\s+to\s+main\s+content|screen\s+reader\s+access)\b/i,
  /\b(?:transfer\s+order|seniority\s+list|civil\s+list|tender\s+notice|nit\s+no\.|e-tender|bid\s+submission)\b/i,
  /\byear\s+of\s+recruitment['"]?\s+means\s+the\s+period\s+of\s+twelve\s+months\b/i,
];

const OPPORTUNITY_SIGNAL_PATTERN =
  /\b(?:recruitments?|vacanc(?:y|ies)|bharti|advt|advertisement|apply\s+online|application\s+form|last\s+date|closing\s+date|age\s+limit|aged?\s+\d{2}\s+(?:to|[-–])\s+\d{2}|eligibility|qualifications?|post\s+of|posts?|constable|clerk|officer|engineer|assistant|teacher|professor|scientist|scholarships?|fellowships?|stipend|apprenticeships?|nats|naps|yojana|schemes?|beneficiar(?:y|ies)|admissions?|examinations?|exams?|jrf|srf|internships?|grants?)\b/i;

/**
 * Strips raw Markdown headings, tables, pipe separators, breadcrumbs, and crawler artifacts.
 */
export function stripMarkdownAndBoilerplate(raw: string | null | undefined): string {
  if (!raw) return "";

  let s = raw
    // Remove markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, "$1")
    // Remove raw URLs
    .replace(/https?:\/\/\S+/gi, " ")
    // Remove markdown table separator rows like |---|---|---| or | :--- | ---: |
    .replace(/\|(?:\s*:?-{2,}:?\s*\|)+/g, " ")
    // Remove markdown headings (#, ##, ###, ####)
    .replace(/(?:^|\s)#{1,6}\s*/g, " ")
    // Remove bold/italic/code markdown markers
    .replace(/[*_`~]+/g, " ")
    // Remove bracketed ellipses & placeholder tokens
    .replace(/\[\.\.\.\]|\[…\]/g, " ")
    // Remove multi-pipe table formatting |||| or | |
    .replace(/\|{2,}/g, " ")
    .replace(/\s\|\s/g, " ")
    .replace(/\|/g, " ")
    // Remove repeated dashes or underscores
    .replace(/[-_]{3,}/g, " ")
    // Remove navigation breadcrumbs like "1. Home 2. | 3. Youth"
    .replace(/\b\d+\.\s*(?:Home|Main|Skip|Menu|Back)\b/gi, " ")
    .replace(
      /\b(?:Skip to main content|Screen Reader Access|A\+ A- A|Toggle navigation|Search here|Last Updated(?:\s*on)?|Visitor Count)\b/gi,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();

  // Clean stray leading/trailing punctuation
  s = s.replace(/^[\s\-:|.,;/\\]+|[\s\-:|.,;/\\]+$/g, "").trim();
  return s;
}

function toSmartTitleCaseIfAllCaps(text: string): string {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length < 8) return text;
  const upperCount = (text.match(/[A-Z]/g) ?? []).length;
  if (upperCount / letters.length < 0.78) return text;

  const acronyms = new Set([
    "UPSC", "SSC", "IBPS", "RRB", "NTA", "UGC", "CSIR", "DST", "ICMR", "DBT",
    "DRDO", "ISRO", "NATS", "NAPS", "NCS", "NSP", "PSU", "ITI", "JRF", "SRF",
    "PHD", "OBC", "SC", "ST", "EWS", "PWBD", "PM", "UP", "MP", "HP", "UK", "JK",
    "UPPSC", "UPSSSC", "BPSC", "RPSC", "MPPSC", "MPSC", "GPSC", "HSSC", "DSSSB",
  ]);
  const minor = new Set(["of", "in", "for", "and", "or", "to", "the", "a", "an", "on", "at", "by", "with"]);

  return text
    .toLowerCase()
    .split(/\s+/)
    .map((word, idx) => {
      const upper = word.toUpperCase();
      if (acronyms.has(upper)) return upper;
      if (idx > 0 && minor.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function cleanReadableTitle(rawTitle: string, domain = ""): string {
  const withoutTrailingSuffix = (rawTitle || "").replace(
    /\s*(?:[|\-–—:]+\s*)?(?:National Portal of India|India\.gov\.in|Home|Official Website.*|Official Portal.*|Welcome to.*|Government of India|Government of [A-Za-z\s]+|Acts\s*(?:&|and)\s*Rules.*|E-Citizen.*)\s*$/i,
    ""
  );

  let t = stripMarkdownAndBoilerplate(withoutTrailingSuffix)
    .replace(
      /\s*(?:[|\-–—:]+\s*)?(?:National Portal of India|India\.gov\.in|Home|Official Website.*|Official Portal.*|Welcome to.*|Government of India|Government of [A-Za-z\s]+|Acts\s*(?:&|and)\s*Rules.*|E-Citizen.*)\s*$/i,
      ""
    )
    .replace(/\.pdf\b/gi, " Notice")
    .replace(/\s+/g, " ")
    .trim();

  t = toSmartTitleCaseIfAllCaps(t);

  if (t.length > 105) {
    const cut = t.slice(0, 102);
    const lastSpace = cut.lastIndexOf(" ");
    t = `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trim()}...`;
  }

  const cleanHost = domain.replace(/^www\./i, "");
  return t || (cleanHost ? `Official Notification — ${cleanHost}` : "Official Notification");
}

export function cleanReadableSummary(
  rawSnippet: string | null | undefined,
  cleanTitle: string,
  domain: string,
  hints?: Partial<EligibilityRules> | null
): string {
  let s = stripMarkdownAndBoilerplate(rawSnippet);

  if (cleanTitle && s.toLowerCase().startsWith(cleanTitle.toLowerCase())) {
    s = s.slice(cleanTitle.length).replace(/^[\s\-:|.,]+/, "").trim();
  }

  // Strip leading repeated numbers/bullets like "(i)", "i)", "1."
  s = s.replace(/^(?:\(?[ivx\d]{1,3}\)|[a-z]\))\s+/i, "").trim();

  if (s.length > 210) {
    const cut = s.slice(0, 207);
    const lastPeriod = cut.lastIndexOf(". ");
    const lastSpace = cut.lastIndexOf(" ");
    if (lastPeriod > 110) {
      s = cut.slice(0, lastPeriod + 1).trim();
    } else {
      s = `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim()}...`;
    }
  }

  if (s.length >= 28 && s.toLowerCase() !== cleanTitle.toLowerCase()) {
    return s;
  }

  // Construct clean fallback summary from structured eligibility hints when snippet was noisy
  const hintParts: string[] = [];
  if (hints?.minEducationLevel) {
    hintParts.push(`Qualification: ${hints.minEducationLevel.replace("_", " ")}`);
  }
  if (hints?.minAge && hints?.maxAge) {
    hintParts.push(`Age limit: ${hints.minAge}–${hints.maxAge} years`);
  } else if (hints?.maxAge) {
    hintParts.push(`Max age: ${hints.maxAge} years`);
  }
  const cleanHost = domain.replace(/^www\./i, "");
  if (hintParts.length > 0) {
    return `Official opportunity on ${cleanHost}. ${hintParts.join(" · ")}.`;
  }
  return `Official notification listed on ${cleanHost}. Check official portal for full eligibility and apply dates.`;
}

export function getReadableAuthorityName(domainOrRaw: string, stateCode?: string | null): string {
  const cleanHost = domainOrRaw.trim().toLowerCase().replace(/^www\./, "");
  if (CURATED_OFFICIAL_AUTHORITIES[cleanHost]) {
    return CURATED_OFFICIAL_AUTHORITIES[cleanHost];
  }
  for (const [knownHost, label] of Object.entries(CURATED_OFFICIAL_AUTHORITIES)) {
    if (cleanHost.endsWith(`.${knownHost}`)) {
      return label;
    }
  }
  if (domainOrRaw.includes(" ") && !domainOrRaw.includes(".")) {
    return stripMarkdownAndBoilerplate(domainOrRaw);
  }
  return stateCode && stateCode !== "IN" ? `${cleanHost}` : cleanHost;
}

export function assessOpportunityQuality(params: {
  url: string;
  title: string;
  snippet?: string | null;
  opportunityType?: OpportunityType;
}): { keep: boolean; qualityScore: number; reason?: string } {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(params.url);
  } catch {
    return { keep: false, qualityScore: 0, reason: "Invalid URL" };
  }

  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
  const path = parsedUrl.pathname.toLowerCase();
  const cleanTitle = cleanReadableTitle(params.title, host);
  const cleanSnippet = stripMarkdownAndBoilerplate(params.snippet);
  const combined = `${cleanTitle} ${cleanSnippet}`;

  // 1. Block non-opportunity judicial / legislative / investment / tax domains
  if (
    BLOCKED_NOISE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`)) ||
    BLOCKED_SUBDOMAIN_PREFIXES.some((p) => host.startsWith(p))
  ) {
    return { keep: false, qualityScore: 0, reason: `Non-opportunity domain: ${host}` };
  }

  // 2. Block generic navigation/legal/tender/login URLs
  if (BLOCKED_URL_PATH_PATTERNS.some((re) => re.test(path))) {
    // Allow root path ONLY if title clearly names a specific recruitment/scholarship/scheme portal or exam
    const isSpecificNamedPortal =
      path === "/" &&
      Boolean(CURATED_OFFICIAL_AUTHORITIES[host]) &&
      OPPORTUNITY_SIGNAL_PATTERN.test(cleanTitle);
    if (!isSpecificNamedPortal) {
      return { keep: false, qualityScore: 0, reason: `Generic or non-opportunity path: ${path}` };
    }
  }

  // 3. Reject generic single/two-word navigation titles
  const lowerTitle = cleanTitle.toLowerCase();
  if (GENERIC_TITLES.has(lowerTitle) || lowerTitle.length < 10) {
    return { keep: false, qualityScore: 0, reason: `Generic title: ${cleanTitle}` };
  }

  // 4. Reject legal/court/acts/rules/portal-welcome noise patterns
  if (NOISE_TITLE_OR_TEXT_PATTERNS.some((re) => re.test(params.title) || re.test(params.snippet ?? ""))) {
    return { keep: false, qualityScore: 0, reason: "Matched legal/boilerplate noise pattern" };
  }

  // 5. Reject raw markdown table gibberish where no readable sentence remains
  const rawPipeCount = (params.snippet?.match(/\|/g) ?? []).length;
  if (rawPipeCount >= 8 && cleanSnippet.length < 50) {
    return { keep: false, qualityScore: 0, reason: "Table/markup noise without readable text" };
  }

  // 6. Require at least one genuine opportunity signal
  const hasSignal = OPPORTUNITY_SIGNAL_PATTERN.test(combined);
  if (!hasSignal) {
    return { keep: false, qualityScore: 10, reason: "No clear job/scheme/scholarship signal" };
  }

  let score = 45;
  if (CURATED_OFFICIAL_AUTHORITIES[host] || Object.keys(CURATED_OFFICIAL_AUTHORITIES).some((d) => host.endsWith(`.${d}`))) {
    score += 35;
  }
  if (host.endsWith(".gov.in") || host.endsWith(".nic.in") || host.endsWith(".ac.in")) {
    score += 15;
  }
  if (/\b(?:apply\s+online|last\s+date|2025|2026|2027|advt|vacancy|scholarship|yojana)\b/i.test(combined)) {
    score += 12;
  }
  if (cleanSnippet.length >= 60) {
    score += 8;
  }

  return { keep: true, qualityScore: Math.min(100, score) };
}
