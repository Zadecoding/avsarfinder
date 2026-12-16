import type { EducationLevel, OpportunityType, SocialCategory } from "@/types/domain";

export interface IndianRegion {
  code: string;
  slug: string;
  name: string;
  type: "state" | "ut" | "national";
}

export const INDIAN_STATES_AND_UTS: IndianRegion[] = [
  { code: "IN", slug: "all-india", name: "All India (Central)", type: "national" },
  { code: "IN-AP", slug: "andhra-pradesh", name: "Andhra Pradesh", type: "state" },
  { code: "IN-AR", slug: "arunachal-pradesh", name: "Arunachal Pradesh", type: "state" },
  { code: "IN-AS", slug: "assam", name: "Assam", type: "state" },
  { code: "IN-BR", slug: "bihar", name: "Bihar", type: "state" },
  { code: "IN-CG", slug: "chhattisgarh", name: "Chhattisgarh", type: "state" },
  { code: "IN-GA", slug: "goa", name: "Goa", type: "state" },
  { code: "IN-GJ", slug: "gujarat", name: "Gujarat", type: "state" },
  { code: "IN-HR", slug: "haryana", name: "Haryana", type: "state" },
  { code: "IN-HP", slug: "himachal-pradesh", name: "Himachal Pradesh", type: "state" },
  { code: "IN-JH", slug: "jharkhand", name: "Jharkhand", type: "state" },
  { code: "IN-KA", slug: "karnataka", name: "Karnataka", type: "state" },
  { code: "IN-KL", slug: "kerala", name: "Kerala", type: "state" },
  { code: "IN-MP", slug: "madhya-pradesh", name: "Madhya Pradesh", type: "state" },
  { code: "IN-MH", slug: "maharashtra", name: "Maharashtra", type: "state" },
  { code: "IN-MN", slug: "manipur", name: "Manipur", type: "state" },
  { code: "IN-ML", slug: "meghalaya", name: "Meghalaya", type: "state" },
  { code: "IN-MZ", slug: "mizoram", name: "Mizoram", type: "state" },
  { code: "IN-NL", slug: "nagaland", name: "Nagaland", type: "state" },
  { code: "IN-OD", slug: "odisha", name: "Odisha", type: "state" },
  { code: "IN-PB", slug: "punjab", name: "Punjab", type: "state" },
  { code: "IN-RJ", slug: "rajasthan", name: "Rajasthan", type: "state" },
  { code: "IN-SK", slug: "sikkim", name: "Sikkim", type: "state" },
  { code: "IN-TN", slug: "tamil-nadu", name: "Tamil Nadu", type: "state" },
  { code: "IN-TG", slug: "telangana", name: "Telangana", type: "state" },
  { code: "IN-TR", slug: "tripura", name: "Tripura", type: "state" },
  { code: "IN-UP", slug: "uttar-pradesh", name: "Uttar Pradesh", type: "state" },
  { code: "IN-UK", slug: "uttarakhand", name: "Uttarakhand", type: "state" },
  { code: "IN-WB", slug: "west-bengal", name: "West Bengal", type: "state" },
  // Union Territories (8)
  { code: "IN-AN", slug: "andaman-and-nicobar", name: "Andaman and Nicobar Islands", type: "ut" },
  { code: "IN-CH", slug: "chandigarh", name: "Chandigarh", type: "ut" },
  { code: "IN-DN", slug: "dadra-nagar-haveli-daman-diu", name: "Dadra & Nagar Haveli and Daman & Diu", type: "ut" },
  { code: "IN-DL", slug: "delhi", name: "Delhi (NCT)", type: "ut" },
  { code: "IN-JK", slug: "jammu-and-kashmir", name: "Jammu and Kashmir", type: "ut" },
  { code: "IN-LA", slug: "ladakh", name: "Ladakh", type: "ut" },
  { code: "IN-LD", slug: "lakshadweep", name: "Lakshadweep", type: "ut" },
  { code: "IN-PY", slug: "puducherry", name: "Puducherry", type: "ut" },
];

export const EDUCATION_LEVELS: {
  value: EducationLevel;
  label: string;
  rank: number;
  aliases: string[];
}[] = [
  { value: "below_10th", label: "Below 10th / Primary", rank: 1, aliases: ["8th", "5th", "middle", "literate"] },
  { value: "10th", label: "10th Pass (Matriculation / SSLC)", rank: 2, aliases: ["matric", "ssc", "high school", "10th"] },
  { value: "12th", label: "12th Pass (Intermediate / HSC)", rank: 3, aliases: ["10+2", "hsc", "intermediate", "senior secondary", "12th"] },
  { value: "iti", label: "ITI / Trade Certificate", rank: 3, aliases: ["iti", "ncvt", "scvt", "trade"] },
  { value: "diploma", label: "Polytechnic / Diploma", rank: 4, aliases: ["diploma", "polytechnic"] },
  { value: "graduate", label: "Graduation (Bachelor's Degree)", rank: 5, aliases: ["graduate", "graduates", "bachelor", "bachelors", "b.tech", "btech", "b.sc", "bsc", "b.a", "ba", "b.com", "bcom", "be", "b.e", "llb", "mbbs", "bba", "bca", "graduation"] },
  { value: "postgraduate", label: "Post-Graduation (Master's Degree)", rank: 6, aliases: ["postgraduate", "postgraduates", "post graduate", "post graduates", "master", "masters", "m.tech", "mtech", "m.sc", "msc", "m.a", "ma", "m.com", "mba", "mca", "llm", "pg"] },
  { value: "doctorate", label: "Doctorate (PhD)", rank: 7, aliases: ["phd", "ph.d", "doctorate", "doctoral"] },
  { value: "postdoctoral", label: "Postdoctoral Research", rank: 8, aliases: ["postdoc", "post-doc", "postdoctoral"] },
];

export const EDUCATION_RANK_MAP: Record<EducationLevel, number> = Object.fromEntries(
  EDUCATION_LEVELS.map((l) => [l.value, l.rank])
) as Record<EducationLevel, number>;

export const SOCIAL_CATEGORIES: SocialCategory[] = [
  "General",
  "OBC",
  "SC",
  "ST",
  "EWS",
  "PwBD",
  "Ex-Serviceman",
];

export const OPPORTUNITY_TYPE_LABELS: Record<OpportunityType, { label: string; plural: string; group: string }> = {
  job: { label: "Government Job", plural: "Government Jobs", group: "Employment" },
  scheme: { label: "Government Scheme", plural: "Government Schemes", group: "Schemes" },
  scholarship: { label: "Scholarship", plural: "Scholarships", group: "Education" },
  fellowship: { label: "Fellowship", plural: "Fellowships", group: "Research" },
  apprenticeship: { label: "Apprenticeship", plural: "Apprenticeships", group: "Skill Development" },
  admission: { label: "Govt Admission / Exam", plural: "Admissions & Exams", group: "Education" },
  grant: { label: "Research Grant", plural: "Research Grants", group: "Research" },
  training: { label: "Skill / Training Programme", plural: "Training Programmes", group: "Skill Development" },
  other: { label: "Official Opportunity", plural: "Other Opportunities", group: "General" },
};

export function findRegionByCodeOrSlug(input?: string | null): IndianRegion | undefined {
  if (!input) return undefined;
  const clean = input.trim().toLowerCase();
  return INDIAN_STATES_AND_UTS.find(
    (r) =>
      r.code.toLowerCase() === clean ||
      r.slug.toLowerCase() === clean ||
      r.name.toLowerCase() === clean
  );
}
