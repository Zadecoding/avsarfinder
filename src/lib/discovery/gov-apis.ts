import { canonicalizeUrl } from "@/lib/security/url-validator";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import { inferOpportunityType } from "./pdf-extractor";
import type { ExtractedOpportunityCandidate } from "./parsers";

export interface GovApiStatus {
  id: string;
  name: string;
  configured: boolean;
  optional: boolean;
  requiredEnvVars: string[];
  docsNote: string;
}

export function getGovApiAdaptersStatus(): GovApiStatus[] {
  return [
    {
      id: "ogd_india",
      name: "Open Government Data Platform India (data.gov.in) (Optional)",
      configured: Boolean(process.env.OGD_INDIA_API_KEY && process.env.OGD_INDIA_RESOURCE_IDS),
      optional: true,
      requiredEnvVars: ["OGD_INDIA_API_KEY", "OGD_INDIA_RESOURCE_IDS"],
      docsNote: "Optional — comma-separated dataset resource UUIDs from data.gov.in alongside your API key.",
    },
    {
      id: "api_setu",
      name: "API Setu (National Public Digital Infrastructure) (Optional)",
      configured:
        process.env.ENABLE_API_SETU !== "false" &&
        Boolean(process.env.API_SETU_CLIENT_ID?.trim() && process.env.API_SETU_API_KEY?.trim()),
      optional: true,
      requiredEnvVars: ["API_SETU_CLIENT_ID", "API_SETU_API_KEY"],
      docsNote: "Optional — skipped automatically unless authorized partner credentials from apisetu.gov.in are set.",
    },
  ];
}

export async function fetchOgdIndiaOpportunities(
  resourceId?: string,
  authorityName = "Open Government Data India"
): Promise<ExtractedOpportunityCandidate[]> {
  const apiKey = process.env.OGD_INDIA_API_KEY;
  const targetIds = resourceId
    ? [resourceId]
    : (process.env.OGD_INDIA_RESOURCE_IDS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

  if (!apiKey || targetIds.length === 0) return [];

  const results: ExtractedOpportunityCandidate[] = [];

  for (const rawId of targetIds) {
    const resId = rawId
      .replace(/^https?:\/\/api\.data\.gov\.in\/resource\//i, "")
      .replace(/^\/?resource\//i, "")
      .replace(/\/.*$/, "")
      .trim();
    if (!resId) continue;

    const url = new URL(`https://api.data.gov.in/resource/${encodeURIComponent(resId)}`);
    url.searchParams.set("api-key", apiKey);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", "50");

    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
    if (!response.ok) continue;

    const payload = (await response.json()) as {
      title?: string;
      records?: Record<string, unknown>[];
    };

    for (const rec of payload.records ?? []) {
      const title = sanitizeUntrustedText(
        String(
          rec.title ||
            rec.scheme_name ||
            rec.scholarship_name ||
            rec.post_name ||
            rec.name ||
            payload.title ||
            ""
        ),
        300
      );
      const rawLink = String(
        rec.url || rec.website || rec.official_url || rec.link || `https://data.gov.in/resource/${resId}`
      );
      if (!title) continue;

      try {
        const canonical = canonicalizeUrl(rawLink);
        const summary = sanitizeUntrustedText(
          String(rec.description || rec.eligibility || rec.benefits || rec.summary || title),
          1500
        );
        results.push({
          title,
          summary,
          sourceUrl: rawLink,
          canonicalUrl: canonical,
          officialNotificationUrl: rawLink,
          authorityName: sanitizeUntrustedText(String(rec.ministry || rec.department || authorityName), 180),
          stateCode: typeof rec.state_code === "string" ? rec.state_code : undefined,
          isNational: !rec.state_code || rec.state_code === "IN",
          opportunityType: inferOpportunityType(title, summary),
          language: "en",
          rawMetadata: { adapter: "ogd_india", resourceId: resId, record: rec },
        });
      } catch {
        // skip invalid url
      }
    }
  }

  return results;
}

export async function fetchApiSetuEndpoint(
  endpointPath: string,
  authorityName = "API Setu Authorized Endpoint"
): Promise<ExtractedOpportunityCandidate[]> {
  const clientId = process.env.API_SETU_CLIENT_ID?.trim();
  const apiKey = process.env.API_SETU_API_KEY?.trim();
  const baseUrl = process.env.API_SETU_BASE_URL || "https://apisetu.gov.in";

  if (process.env.ENABLE_API_SETU === "false" || !clientId || !apiKey) return [];

  const target = endpointPath.startsWith("http")
    ? endpointPath
    : `${baseUrl.replace(/\/$/, "")}/${endpointPath.replace(/^\//, "")}`;

  const response = await fetch(target, {
    headers: {
      Accept: "application/json",
      "X-APISETU-CLIENTID": clientId,
      "X-APISETU-APIKEY": apiKey,
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`API Setu HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    items?: Record<string, unknown>[];
    data?: Record<string, unknown>[];
  };

  const rows = data.items || data.data || [];
  const candidates: ExtractedOpportunityCandidate[] = [];

  for (const row of rows) {
    const title = sanitizeUntrustedText(String(row.title || row.name || ""), 300);
    const link = String(row.url || row.link || target);
    if (!title) continue;
    try {
      const canonical = canonicalizeUrl(link);
      const summary = sanitizeUntrustedText(String(row.description || row.summary || title), 1500);
      candidates.push({
        title,
        summary,
        sourceUrl: link,
        canonicalUrl: canonical,
        officialNotificationUrl: link,
        authorityName,
        isNational: true,
        opportunityType: inferOpportunityType(title, summary),
        language: "en",
        rawMetadata: { adapter: "api_setu", row },
      });
    } catch {
      // skip
    }
  }

  return candidates;
}
