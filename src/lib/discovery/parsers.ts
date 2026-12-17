import * as cheerio from "cheerio";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import { canonicalizeUrl, isOfficialIndianGovDomain } from "@/lib/security/url-validator";
import {
  extractEligibilityHintsFromText,
  inferOpportunityType,
} from "./pdf-extractor";
import {
  assessOpportunityQuality,
  cleanReadableSummary,
  cleanReadableTitle,
} from "@/lib/search/quality-filter";
import type { EligibilityRules, OpportunityType } from "@/types/domain";

export interface ExtractedOpportunityCandidate {
  title: string;
  summary: string;
  sourceUrl: string;
  canonicalUrl: string;
  officialNotificationUrl?: string;
  officialApplicationUrl?: string;
  pdfUrl?: string;
  authorityName: string;
  stateCode?: string;
  isNational: boolean;
  opportunityType: OpportunityType;
  publishedAt?: string;
  applicationDeadline?: string;
  language: "en" | "hi" | "bilingual";
  eligibilityHints?: Partial<EligibilityRules>;
  rawMetadata?: Record<string, unknown>;
}

export interface DiscoveredOutboundSource {
  url: string;
  title: string;
  domain: string;
  isOfficialGovDomain: boolean;
  relationshipType: "portal_to_rss" | "portal_to_sitemap" | "links_to";
}

export interface ParsedSourcePayload {
  opportunities: ExtractedOpportunityCandidate[];
  outboundSources: DiscoveredOutboundSource[];
  nestedSitemapUrls: string[];
}

const OPPORTUNITY_LINK_KEYWORDS =
  /\b(recruitments?|vacanc(?:y|ies)|bharti|notifications?|advt|advertisements?|schemes?|yojana|scholarships?|fellowships?|apprenticeships?|internships?|admissions?|careers?|jobs?|apply|notices?|circulars?|results?|grants?)\b/i;

export function parseRssOrAtomFeed(
  xmlText: string,
  baseUrl: string,
  authorityName: string,
  stateCode?: string | null
): ParsedSourcePayload {
  const $ = cheerio.load(xmlText, { xmlMode: true });
  const opportunities: ExtractedOpportunityCandidate[] = [];

  // RSS 2.0 <item>
  $("item").each((_, el) => {
    const title = sanitizeUntrustedText($(el).find("title").first().text(), 300);
    const link = $(el).find("link").first().text().trim();
    const desc = sanitizeUntrustedText($(el).find("description").first().text(), 1500);
    const pubDate = $(el).find("pubDate").first().text().trim();

    if (!title || !link) return;
    try {
      const resolved = new URL(link, baseUrl).toString();
      const canonical = canonicalizeUrl(resolved);
      const signals = extractEligibilityHintsFromText(`${title} ${desc}`);
      const isPdf = canonical.toLowerCase().endsWith(".pdf");

      opportunities.push({
        title,
        summary: desc || title,
        sourceUrl: resolved,
        canonicalUrl: canonical,
        officialNotificationUrl: resolved,
        pdfUrl: isPdf ? resolved : undefined,
        authorityName,
        stateCode: stateCode ?? undefined,
        isNational: !stateCode || stateCode === "IN",
        opportunityType: inferOpportunityType(title, desc),
        publishedAt: pubDate && !Number.isNaN(Date.parse(pubDate)) ? new Date(pubDate).toISOString() : undefined,
        applicationDeadline: signals.detectedDeadline
          ? new Date(signals.detectedDeadline).toISOString()
          : undefined,
        language: signals.language,
        eligibilityHints: signals.hints,
        rawMetadata: { adapter: "rss" },
      });
    } catch {
      // skip invalid url
    }
  });

  // Atom <entry>
  $("entry").each((_, el) => {
    const title = sanitizeUntrustedText($(el).find("title").first().text(), 300);
    const href =
      $(el).find("link[rel='alternate']").attr("href") ||
      $(el).find("link").first().attr("href") ||
      "";
    const summary = sanitizeUntrustedText(
      $(el).find("summary").first().text() || $(el).find("content").first().text(),
      1500
    );
    const updated =
      $(el).find("published").first().text().trim() ||
      $(el).find("updated").first().text().trim();

    if (!title || !href) return;
    try {
      const resolved = new URL(href, baseUrl).toString();
      const canonical = canonicalizeUrl(resolved);
      const signals = extractEligibilityHintsFromText(`${title} ${summary}`);
      const isPdf = canonical.toLowerCase().endsWith(".pdf");

      opportunities.push({
        title,
        summary: summary || title,
        sourceUrl: resolved,
        canonicalUrl: canonical,
        officialNotificationUrl: resolved,
        pdfUrl: isPdf ? resolved : undefined,
        authorityName,
        stateCode: stateCode ?? undefined,
        isNational: !stateCode || stateCode === "IN",
        opportunityType: inferOpportunityType(title, summary),
        publishedAt: updated && !Number.isNaN(Date.parse(updated)) ? new Date(updated).toISOString() : undefined,
        applicationDeadline: signals.detectedDeadline
          ? new Date(signals.detectedDeadline).toISOString()
          : undefined,
        language: signals.language,
        eligibilityHints: signals.hints,
        rawMetadata: { adapter: "atom" },
      });
    } catch {
      // skip
    }
  });

  return { opportunities, outboundSources: [], nestedSitemapUrls: [] };
}

export function parseSitemapXml(
  xmlText: string,
  baseUrl: string,
  authorityName: string,
  stateCode?: string | null
): ParsedSourcePayload {
  const $ = cheerio.load(xmlText, { xmlMode: true });
  const nestedSitemapUrls: string[] = [];
  const opportunities: ExtractedOpportunityCandidate[] = [];

  $("sitemap > loc").each((_, el) => {
    const loc = $(el).text().trim();
    if (loc) nestedSitemapUrls.push(loc);
  });

  $("url").each((_, el) => {
    const loc = $(el).find("loc").first().text().trim();
    const lastmod = $(el).find("lastmod").first().text().trim();
    if (!loc) return;

    const slugPart = loc.split("/").filter(Boolean).pop() ?? loc;
    const readableTitle = sanitizeUntrustedText(
      decodeURIComponent(slugPart).replace(/[-_]/g, " ").replace(/\.(html?|pdf|aspx|php)$/i, ""),
      200
    );

    if (!OPPORTUNITY_LINK_KEYWORDS.test(loc) && !OPPORTUNITY_LINK_KEYWORDS.test(readableTitle)) {
      return;
    }

    try {
      const resolved = new URL(loc, baseUrl).toString();
      const canonical = canonicalizeUrl(resolved);
      const isPdf = canonical.toLowerCase().endsWith(".pdf");
      opportunities.push({
        title: readableTitle || "Official Notification",
        summary: `Discovered via official sitemap at ${new URL(baseUrl).hostname}`,
        sourceUrl: resolved,
        canonicalUrl: canonical,
        officialNotificationUrl: resolved,
        pdfUrl: isPdf ? resolved : undefined,
        authorityName,
        stateCode: stateCode ?? undefined,
        isNational: !stateCode || stateCode === "IN",
        opportunityType: inferOpportunityType(readableTitle, loc),
        publishedAt: lastmod && !Number.isNaN(Date.parse(lastmod)) ? new Date(lastmod).toISOString() : undefined,
        language: "en",
        rawMetadata: { adapter: "sitemap" },
      });
    } catch {
      // skip
    }
  });

  return { opportunities, outboundSources: [], nestedSitemapUrls };
}

export function parseHtmlSourcePage(
  html: string,
  baseUrl: string,
  authorityName: string,
  stateCode?: string | null
): ParsedSourcePayload {
  const $ = cheerio.load(html);
  const opportunities: ExtractedOpportunityCandidate[] = [];
  const outboundSources: DiscoveredOutboundSource[] = [];
  const seenOpp = new Set<string>();
  const seenOutbound = new Set<string>();

  const baseHost = new URL(baseUrl).hostname.toLowerCase();

  // Discover RSS / Atom / Sitemap feeds advertised in <head>
  $('link[rel="alternate"]').each((_, el) => {
    const type = ($(el).attr("type") || "").toLowerCase();
    const href = $(el).attr("href");
    if (!href) return;
    if (type.includes("rss") || type.includes("atom") || type.includes("xml")) {
      try {
        const resolved = canonicalizeUrl(new URL(href, baseUrl).toString());
        const dom = isOfficialIndianGovDomain(resolved);
        if (!seenOutbound.has(resolved)) {
          seenOutbound.add(resolved);
          outboundSources.push({
            url: resolved,
            title: sanitizeUntrustedText($(el).attr("title") || `${authorityName} Feed`, 150),
            domain: dom.domain,
            isOfficialGovDomain: dom.isOfficial,
            relationshipType: "portal_to_rss",
          });
        }
      } catch {
        // skip
      }
    }
  });

  // Extract links for opportunities and official government portal graph discovery
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("mailto:")) {
      return;
    }

    const anchorText = sanitizeUntrustedText($(el).text(), 280);
    const parentText = sanitizeUntrustedText($(el).closest("li, tr, div, article, p").text(), 500);

    try {
      const resolved = new URL(href, baseUrl).toString();
      const parsed = new URL(resolved);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
      const canonical = canonicalizeUrl(resolved);
      const domainInfo = isOfficialIndianGovDomain(canonical);

      // Outbound official domain link -> candidate source for source graph
      if (parsed.hostname.toLowerCase() !== baseHost && domainInfo.isOfficial) {
        const rootUrl = `${parsed.protocol}//${parsed.hostname}`;
        if (!seenOutbound.has(rootUrl)) {
          seenOutbound.add(rootUrl);
          outboundSources.push({
            url: rootUrl,
            title: anchorText || domainInfo.domain,
            domain: domainInfo.domain,
            isOfficialGovDomain: domainInfo.isOfficial,
            relationshipType: "links_to",
          });
        }
      }

      // Opportunity extraction (links to PDFs or relevant announcement pages)
      const isPdf = parsed.pathname.toLowerCase().endsWith(".pdf");
      const textSignal = `${anchorText} ${parsed.pathname}`;
      if ((isPdf || OPPORTUNITY_LINK_KEYWORDS.test(textSignal)) && anchorText.length >= 10) {
        if (seenOpp.has(canonical)) return;
        const quality = assessOpportunityQuality({
          url: canonical,
          title: anchorText,
          snippet: parentText,
        });
        if (!quality.keep) return;

        seenOpp.add(canonical);
        const cleanTitle = cleanReadableTitle(anchorText, parsed.hostname);
        const signals = extractEligibilityHintsFromText(`${cleanTitle} ${parentText}`);
        const cleanSummary = cleanReadableSummary(
          parentText && parentText !== anchorText ? parentText : anchorText,
          cleanTitle,
          parsed.hostname,
          signals.hints
        );

        opportunities.push({
          title: cleanTitle,
          summary: cleanSummary,
          sourceUrl: resolved,
          canonicalUrl: canonical,
          officialNotificationUrl: resolved,
          pdfUrl: isPdf ? resolved : undefined,
          authorityName,
          stateCode: stateCode ?? undefined,
          isNational: !stateCode || stateCode === "IN",
          opportunityType: inferOpportunityType(cleanTitle, cleanSummary),
          applicationDeadline: signals.detectedDeadline
            ? new Date(signals.detectedDeadline).toISOString()
            : undefined,
          language: signals.language,
          eligibilityHints: signals.hints,
          rawMetadata: { adapter: "html" },
        });
      }
    } catch {
      // ignore malformed links
    }
  });

  return { opportunities, outboundSources, nestedSitemapUrls: [] };
}
