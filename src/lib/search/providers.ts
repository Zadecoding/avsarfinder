import { canonicalizeUrl, isOfficialIndianGovDomain } from "@/lib/security/url-validator";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import {
  checkProviderBudget,
  geminiSearchGrounding,
  getAiBudgetConfig,
  getCachedSearch,
  isGeminiConfigured,
  recordProviderUsage,
  setCachedSearch,
} from "@/lib/ai/gemini-client";

export interface WebSearchResult {
  title: string;
  url: string;
  canonicalUrl: string;
  snippet: string;
  provider: string;
  isOfficialGovDomain: boolean;
  domain: string;
}

export interface SearchProviderInfo {
  id: string;
  name: string;
  configured: boolean;
  optional: boolean;
  requiredEnvVars: string[];
}

export interface SearchProviderAdapter {
  id: string;
  name: string;
  optional: boolean;
  requiredEnvVars: string[];
  isConfigured(): boolean;
  search(query: string, maxResults?: number): Promise<WebSearchResult[]>;
}

function normalizeResult(
  rawUrl: string,
  title: string,
  snippet: string,
  provider: string
): WebSearchResult | null {
  try {
    const canonical = canonicalizeUrl(rawUrl);
    const domainInfo = isOfficialIndianGovDomain(canonical);
    return {
      title: sanitizeUntrustedText(title, 300),
      url: rawUrl,
      canonicalUrl: canonical,
      snippet: sanitizeUntrustedText(snippet, 600),
      provider,
      isOfficialGovDomain: domainInfo.isOfficial,
      domain: domainInfo.domain,
    };
  } catch {
    return null;
  }
}

class GeminiSearchGroundingAdapter implements SearchProviderAdapter {
  id = "gemini_search";
  name = "Google Gemini Search Grounding (Optional)";
  optional = true;
  requiredEnvVars = ["GEMINI_API_KEY", "ENABLE_GEMINI_GROUNDING_SEARCH"];

  isConfigured(): boolean {
    return (
      process.env.ENABLE_GEMINI_GROUNDING_SEARCH === "true" &&
      isGeminiConfigured()
    );
  }

  async search(query: string, maxResults = 10): Promise<WebSearchResult[]> {
    const grounded = await geminiSearchGrounding(query);
    if (!grounded) return [];
    return grounded.sources
      .slice(0, maxResults)
      .map((s) => normalizeResult(s.url, s.title, s.snippet, this.id))
      .filter((r): r is WebSearchResult => r !== null);
  }
}

class GoogleCseAdapter implements SearchProviderAdapter {
  id = "google_cse";
  name = "Google Custom Search JSON API (Optional)";
  optional = true;
  requiredEnvVars = ["GOOGLE_CSE_API_KEY", "GOOGLE_CSE_CX"];

  isConfigured(): boolean {
    return Boolean(process.env.GOOGLE_CSE_API_KEY && process.env.GOOGLE_CSE_CX);
  }

  async search(query: string, maxResults = 10): Promise<WebSearchResult[]> {
    const key = process.env.GOOGLE_CSE_API_KEY;
    const cx = process.env.GOOGLE_CSE_CX;
    if (!key || !cx) return [];

    const cached = await getCachedSearch<WebSearchResult[]>(this.id, query);
    if (cached) return cached.results.slice(0, maxResults);

    const url = new URL("https://www.googleapis.com/customsearch/v1");
    url.searchParams.set("key", key);
    url.searchParams.set("cx", cx);
    url.searchParams.set("q", query);
    url.searchParams.set("num", String(Math.min(maxResults, 10)));
    url.searchParams.set("gl", "in");

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`Google CSE HTTP ${res.status}`);
    const data = (await res.json()) as {
      items?: { title?: string; link?: string; snippet?: string }[];
    };

    const items = (data.items ?? [])
      .map((item) =>
        item.link
          ? normalizeResult(item.link, item.title ?? "", item.snippet ?? "", this.id)
          : null
      )
      .filter((r): r is WebSearchResult => r !== null);

    await recordProviderUsage({
      provider: this.id,
      operation: "search",
      metadata: { query, count: items.length },
    });
    const budget = await getAiBudgetConfig();
    await setCachedSearch(this.id, query, items, {}, budget.searchCacheTtlHours);
    return items;
  }
}

class SerperAdapter implements SearchProviderAdapter {
  id = "serper";
  name = "Serper Google Search API (Optional)";
  optional = true;
  requiredEnvVars = ["SERPER_API_KEY"];

  isConfigured(): boolean {
    return Boolean(process.env.SERPER_API_KEY);
  }

  async search(query: string, maxResults = 10): Promise<WebSearchResult[]> {
    const key = process.env.SERPER_API_KEY;
    if (!key) return [];

    const cached = await getCachedSearch<WebSearchResult[]>(this.id, query);
    if (cached) return cached.results.slice(0, maxResults);

    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "X-API-KEY": key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: query, gl: "in", num: Math.min(maxResults, 20) }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
    const data = (await res.json()) as {
      organic?: { title?: string; link?: string; snippet?: string }[];
    };

    const items = (data.organic ?? [])
      .map((item) =>
        item.link
          ? normalizeResult(item.link, item.title ?? "", item.snippet ?? "", this.id)
          : null
      )
      .filter((r): r is WebSearchResult => r !== null);

    void recordProviderUsage({
      provider: this.id,
      operation: "search",
      metadata: { query, count: items.length },
    }).catch(() => {});
    void getAiBudgetConfig()
      .then((budget) =>
        setCachedSearch(this.id, query, items, {}, budget.searchCacheTtlHours)
      )
      .catch(() => {});
    return items;
  }
}

class TavilyAdapter implements SearchProviderAdapter {
  id = "tavily";
  name = "Tavily Search API";
  optional = false;
  requiredEnvVars = ["TAVILY_API_KEY"];

  isConfigured(): boolean {
    return Boolean(process.env.TAVILY_API_KEY);
  }

  async search(query: string, maxResults = 10): Promise<WebSearchResult[]> {
    const key = process.env.TAVILY_API_KEY;
    if (!key) return [];

    const cached = await getCachedSearch<WebSearchResult[]>(this.id, query);
    if (cached) return cached.results.slice(0, maxResults);

    const budgetCheck = await checkProviderBudget("tavily");
    if (!budgetCheck.allowed) return [];

    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        query,
        max_results: Math.min(maxResults, 20),
        search_depth: "basic",
        include_domains: ["gov.in", "nic.in", "ac.in", "res.in"],
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
    const data = (await res.json()) as {
      results?: { title?: string; url?: string; content?: string }[];
    };

    const items = (data.results ?? [])
      .map((item) =>
        item.url
          ? normalizeResult(item.url, item.title ?? "", item.content ?? "", this.id)
          : null
      )
      .filter((r): r is WebSearchResult => r !== null);

    void recordProviderUsage({
      provider: this.id,
      operation: "search",
      metadata: { query, count: items.length },
    }).catch(() => {});
    void getAiBudgetConfig()
      .then((budget) =>
        setCachedSearch(this.id, query, items, {}, budget.searchCacheTtlHours)
      )
      .catch(() => {});
    return items;
  }
}

class BraveSearchAdapter implements SearchProviderAdapter {
  id = "brave";
  name = "Brave Web Search API (Optional)";
  optional = true;
  requiredEnvVars = ["BRAVE_SEARCH_API_KEY"];

  isConfigured(): boolean {
    if (process.env.ENABLE_BRAVE_SEARCH === "false") return false;
    return Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim());
  }

  async search(query: string, maxResults = 10): Promise<WebSearchResult[]> {
    const key = process.env.BRAVE_SEARCH_API_KEY;
    if (!key) return [];

    const cached = await getCachedSearch<WebSearchResult[]>(this.id, query);
    if (cached) return cached.results.slice(0, maxResults);

    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.searchParams.set("q", query);
    url.searchParams.set("country", "in");
    url.searchParams.set("count", String(Math.min(maxResults, 20)));

    const res = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": key,
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`Brave Search HTTP ${res.status}`);
    const data = (await res.json()) as {
      web?: { results?: { title?: string; url?: string; description?: string }[] };
    };

    const items = (data.web?.results ?? [])
      .map((item) =>
        item.url
          ? normalizeResult(item.url, item.title ?? "", item.description ?? "", this.id)
          : null
      )
      .filter((r): r is WebSearchResult => r !== null);

    await recordProviderUsage({
      provider: this.id,
      operation: "search",
      metadata: { query, count: items.length },
    });
    const budget = await getAiBudgetConfig();
    await setCachedSearch(this.id, query, items, {}, budget.searchCacheTtlHours);
    return items;
  }
}

class CustomWebhookSearchAdapter implements SearchProviderAdapter {
  id = "custom_webhook";
  name = "Custom Configurable Search Endpoint (Optional)";
  optional = true;
  requiredEnvVars = ["CUSTOM_SEARCH_API_URL"];

  isConfigured(): boolean {
    return Boolean(process.env.CUSTOM_SEARCH_API_URL);
  }

  async search(query: string, maxResults = 10): Promise<WebSearchResult[]> {
    const endpoint = process.env.CUSTOM_SEARCH_API_URL;
    if (!endpoint) return [];

    const url = new URL(endpoint);
    url.searchParams.set("q", query);
    url.searchParams.set("limit", String(maxResults));

    const headers: Record<string, string> = { Accept: "application/json" };
    if (process.env.CUSTOM_SEARCH_API_KEY) {
      headers.Authorization = `Bearer ${process.env.CUSTOM_SEARCH_API_KEY}`;
    }

    const res = await fetch(url.toString(), {
      headers,
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`Custom Search HTTP ${res.status}`);
    const data = (await res.json()) as {
      results?: { title?: string; url?: string; snippet?: string }[];
    };

    return (data.results ?? [])
      .map((item) =>
        item.url
          ? normalizeResult(item.url, item.title ?? "", item.snippet ?? "", this.id)
          : null
      )
      .filter((r): r is WebSearchResult => r !== null);
  }
}

const PROVIDERS: SearchProviderAdapter[] = [
  new GeminiSearchGroundingAdapter(),
  new TavilyAdapter(),
  new GoogleCseAdapter(),
  new SerperAdapter(),
  new BraveSearchAdapter(),
  new CustomWebhookSearchAdapter(),
];

export function getSearchProvidersStatus(): SearchProviderInfo[] {
  return PROVIDERS.map((p) => ({
    id: p.id,
    name: p.name,
    configured: p.isConfigured(),
    optional: p.optional,
    requiredEnvVars: p.requiredEnvVars,
  }));
}

export async function runConfiguredWebSearch(
  query: string,
  maxResultsPerProvider = 10
): Promise<{
  results: WebSearchResult[];
  providersUsed: string[];
  errors: { provider: string; error: string }[];
}> {
  const activeProviders = PROVIDERS.filter((p) => p.isConfigured());
  if (activeProviders.length === 0) {
    return { results: [], providersUsed: [], errors: [] };
  }

  const results: WebSearchResult[] = [];
  const providersUsed: string[] = [];
  const errors: { provider: string; error: string }[] = [];
  const seen = new Set<string>();

  const settled = await Promise.allSettled(
    activeProviders.map(async (provider) => {
      const items = await provider.search(query, maxResultsPerProvider);
      return { providerId: provider.id, items };
    })
  );

  for (let i = 0; i < settled.length; i++) {
    const outcome = settled[i];
    const providerId = activeProviders[i].id;
    if (outcome.status === "fulfilled") {
      providersUsed.push(providerId);
      for (const item of outcome.value.items) {
        if (!seen.has(item.canonicalUrl)) {
          seen.add(item.canonicalUrl);
          results.push(item);
        }
      }
    } else {
      errors.push({
        provider: providerId,
        error: outcome.reason instanceof Error ? outcome.reason.message : "Unknown error",
      });
    }
  }

  return { results, providersUsed, errors };
}
