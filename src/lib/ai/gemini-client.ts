import crypto from "node:crypto";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export { Type, type Schema };

export interface AiBudgetConfig {
  dailyGeminiTokenLimit: number;
  monthlyGeminiTokenLimit: number;
  dailyGeminiSearchLimit: number;
  dailyTavilySearchLimit: number;
  enableGeminiGrounding: boolean;
  enableGeminiExtraction: boolean;
  enableGeminiExplanations: boolean;
  searchCacheTtlHours: number;
}

export const DEFAULT_AI_BUDGET: AiBudgetConfig = {
  dailyGeminiTokenLimit: 500_000,
  monthlyGeminiTokenLimit: 10_000_000,
  dailyGeminiSearchLimit: 150,
  dailyTavilySearchLimit: 200,
  enableGeminiGrounding: true,
  enableGeminiExtraction: true,
  enableGeminiExplanations: true,
  searchCacheTtlHours: 6,
};

export interface GeminiGroundedResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface GeminiGroundingOutput {
  text: string;
  webSearchQueries: string[];
  sources: GeminiGroundedResultItem[];
  fromCache: boolean;
  tokensUsed: number;
}

const memoryCache = new Map<string, { expiresAt: number; payload: unknown }>();
let usageSummaryCache:
  | {
      expiresAt: number;
      value: {
        todayTokens: number;
        monthTokens: number;
        todayGeminiSearches: number;
        todayTavilySearches: number;
        todayExplainCalls: number;
        budget: AiBudgetConfig;
      };
    }
  | null = null;

export function getGeminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

export function getDefaultGeminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
}

function createGenAiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

export async function getAiBudgetConfig(): Promise<AiBudgetConfig> {
  const admin = createAdminSupabaseClient();
  if (!admin) return DEFAULT_AI_BUDGET;
  try {
    const { data } = await admin
      .from("system_configs")
      .select("value")
      .eq("key", "ai_budget_config")
      .maybeSingle();
    if (data?.value) {
      return { ...DEFAULT_AI_BUDGET, ...(data.value as Partial<AiBudgetConfig>) };
    }
  } catch {
    // fallback
  }
  return DEFAULT_AI_BUDGET;
}

export async function getProviderUsageSummary(): Promise<{
  todayTokens: number;
  monthTokens: number;
  todayGeminiSearches: number;
  todayTavilySearches: number;
  todayExplainCalls: number;
  budget: AiBudgetConfig;
}> {
  const budget = await getAiBudgetConfig();
  if (usageSummaryCache && usageSummaryCache.expiresAt > Date.now()) {
    return usageSummaryCache.value;
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      todayTokens: 0,
      monthTokens: 0,
      todayGeminiSearches: 0,
      todayTavilySearches: 0,
      todayExplainCalls: 0,
      budget,
    };
  }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthStartStr = `${todayStr.slice(0, 7)}-01`;

  const { data: rows } = await admin
    .from("provider_usage_logs")
    .select("provider, total_tokens, request_count, usage_date")
    .gte("usage_date", monthStartStr);

  let todayTokens = 0;
  let monthTokens = 0;
  let todayGeminiSearches = 0;
  let todayTavilySearches = 0;
  let todayExplainCalls = 0;

  for (const row of rows ?? []) {
    const tokens = Number(row.total_tokens ?? 0);
    const reqs = Number(row.request_count ?? 1);
    monthTokens += tokens;
    if (row.usage_date === todayStr) {
      todayTokens += tokens;
      if (row.provider === "gemini_search") todayGeminiSearches += reqs;
      if (row.provider === "tavily") todayTavilySearches += reqs;
      if (row.provider === "gemini_explain") todayExplainCalls += reqs;
    }
  }

  const summary = {
    todayTokens,
    monthTokens,
    todayGeminiSearches,
    todayTavilySearches,
    todayExplainCalls,
    budget,
  };
  usageSummaryCache = { expiresAt: Date.now() + 60_000, value: summary };
  return summary;
}

export async function checkProviderBudget(
  provider: "gemini_search" | "gemini_extract" | "gemini_explain" | "tavily"
): Promise<{ allowed: boolean; reason?: string }> {
  const summary = await getProviderUsageSummary();
  const { budget } = summary;

  if (provider === "tavily") {
    if (summary.todayTavilySearches >= budget.dailyTavilySearchLimit) {
      return { allowed: false, reason: "Daily Tavily search quota budget reached." };
    }
    return { allowed: true };
  }

  if (provider === "gemini_search" && !budget.enableGeminiGrounding) {
    return { allowed: false, reason: "Gemini Search Grounding disabled in budget config." };
  }
  if (provider === "gemini_extract" && !budget.enableGeminiExtraction) {
    return { allowed: false, reason: "Gemini AI extraction disabled in budget config." };
  }
  if (provider === "gemini_explain" && !budget.enableGeminiExplanations) {
    return { allowed: false, reason: "Gemini explanations disabled in budget config." };
  }

  if (summary.todayTokens >= budget.dailyGeminiTokenLimit) {
    return { allowed: false, reason: "Daily Gemini token budget reached." };
  }
  if (summary.monthTokens >= budget.monthlyGeminiTokenLimit) {
    return { allowed: false, reason: "Monthly Gemini token budget reached." };
  }
  if (
    provider === "gemini_search" &&
    summary.todayGeminiSearches >= budget.dailyGeminiSearchLimit
  ) {
    return { allowed: false, reason: "Daily Gemini Search Grounding request budget reached." };
  }

  return { allowed: true };
}

export async function recordProviderUsage(params: {
  provider: string;
  operation: string;
  modelName?: string;
  promptTokens?: number;
  candidatesTokens?: number;
  totalTokens?: number;
  requestCount?: number;
  metadata?: Record<string, unknown>;
}) {
  const admin = createAdminSupabaseClient();
  if (!admin) return;
  const total =
    params.totalTokens ?? (params.promptTokens ?? 0) + (params.candidatesTokens ?? 0);
  // Rough Flash estimation solely for observability
  const estCost = Number(((total / 1_000_000) * 0.35).toFixed(6));

  await admin.from("provider_usage_logs").insert({
    provider: params.provider,
    operation: params.operation,
    model_name: params.modelName ?? null,
    prompt_tokens: params.promptTokens ?? 0,
    candidates_tokens: params.candidatesTokens ?? 0,
    total_tokens: total,
    request_count: params.requestCount ?? 1,
    estimated_cost_usd: estCost,
    metadata: params.metadata ?? {},
  });
}

export function buildSearchCacheKey(provider: string, query: string): string {
  return crypto
    .createHash("sha256")
    .update(`${provider}:${query.trim().toLowerCase()}`)
    .digest("hex");
}

export async function getCachedSearch<T>(
  provider: string,
  query: string
): Promise<{ results: T; groundingMetadata?: Record<string, unknown> } | null> {
  const key = buildSearchCacheKey(provider, query);
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.payload as { results: T; groundingMetadata?: Record<string, unknown> };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) return null;

  const { data } = await admin
    .from("search_cache")
    .select("results, grounding_metadata, expires_at")
    .eq("cache_key", key)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (!data) return null;
  const payload = {
    results: data.results as T,
    groundingMetadata: (data.grounding_metadata as Record<string, unknown>) ?? {},
  };
  memoryCache.set(key, {
    expiresAt: new Date(data.expires_at).getTime(),
    payload,
  });
  return payload;
}

export async function setCachedSearch(
  provider: string,
  query: string,
  results: unknown,
  groundingMetadata: Record<string, unknown> = {},
  ttlHours = 6
) {
  const key = buildSearchCacheKey(provider, query);
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);
  memoryCache.set(key, {
    expiresAt: expiresAt.getTime(),
    payload: { results, groundingMetadata },
  });

  const admin = createAdminSupabaseClient();
  if (!admin) return;
  await admin.from("search_cache").upsert(
    {
      cache_key: key,
      provider,
      query_text: query.slice(0, 500),
      results,
      grounding_metadata: groundingMetadata,
      expires_at: expiresAt.toISOString(),
    },
    { onConflict: "cache_key" }
  );
}

/**
 * Performs Google Search Grounding via @google/genai.
 * Uses caching and enforces daily/monthly token & request budgets.
 */
export async function geminiSearchGrounding(
  query: string,
  options: { model?: string; bypassCache?: boolean } = {}
): Promise<GeminiGroundingOutput | null> {
  if (!options.bypassCache) {
    const cached = await getCachedSearch<GeminiGroundedResultItem[]>(
      "gemini_search",
      query
    );
    if (cached) {
      return {
        text: String(cached.groundingMetadata?.text ?? ""),
        webSearchQueries: (cached.groundingMetadata?.webSearchQueries as string[]) ?? [],
        sources: cached.results,
        fromCache: true,
        tokensUsed: 0,
      };
    }
  }

  const client = createGenAiClient();
  if (!client) return null;

  const budgetCheck = await checkProviderBudget("gemini_search");
  if (!budgetCheck.allowed) {
    return null;
  }

  const budget = await getAiBudgetConfig();
  const model = options.model || getDefaultGeminiModel();

  let response;
  try {
    response = await client.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Search for official Indian government notifications and active opportunities matching: "${query}". Prioritize official .gov.in, .nic.in, and .ac.in sources and recently published active opportunities. Summarize each found official opportunity with its title, authority, deadline if explicitly stated, and official URL.`,
            },
          ],
        },
      ],
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.1,
      },
    });
  } catch {
    return null;
  }

  const candidate = response.candidates?.[0];
  const metadata = candidate?.groundingMetadata;
  const webSearchQueries = metadata?.webSearchQueries ?? [];
  const rawChunks = metadata?.groundingChunks ?? [];

  const sources: GeminiGroundedResultItem[] = [];
  const seenUrls = new Set<string>();

  for (const chunk of rawChunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title || "Official Source";
    if (!uri || seenUrls.has(uri)) continue;
    seenUrls.add(uri);
    sources.push({
      title,
      url: uri,
      snippet: (response.text ?? "").slice(0, 400),
    });
  }

  const usage = response.usageMetadata;
  const tokensUsed = usage?.totalTokenCount ?? 0;

  await recordProviderUsage({
    provider: "gemini_search",
    operation: "google_search_grounding",
    modelName: model,
    promptTokens: usage?.promptTokenCount ?? 0,
    candidatesTokens: usage?.candidatesTokenCount ?? 0,
    totalTokens: tokensUsed,
    metadata: { query, webSearchQueries, sourceCount: sources.length },
  });

  await setCachedSearch(
    "gemini_search",
    query,
    sources,
    { text: response.text ?? "", webSearchQueries },
    budget.searchCacheTtlHours
  );

  return {
    text: response.text ?? "",
    webSearchQueries,
    sources,
    fromCache: false,
    tokensUsed,
  };
}

/**
 * Generates strict structured JSON output via @google/genai responseJsonSchema.
 */
export async function geminiStructuredJson<T>(params: {
  providerKey: "gemini_extract" | "gemini_explain";
  operation: string;
  systemInstruction: string;
  prompt: string;
  schema: Schema;
  model?: string;
  timeoutMs?: number;
}): Promise<{ data: T | null; tokensUsed: number; model: string; skippedReason?: string }> {
  const client = createGenAiClient();
  const model = params.model || getDefaultGeminiModel();

  if (!client) {
    return { data: null, tokensUsed: 0, model, skippedReason: "GEMINI_API_KEY not configured" };
  }

  const budgetCheck = await checkProviderBudget(params.providerKey);
  if (!budgetCheck.allowed) {
    return { data: null, tokensUsed: 0, model, skippedReason: budgetCheck.reason };
  }

  let response;
  try {
    const callPromise = client.models.generateContent({
      model,
      contents: params.prompt,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: params.schema,
        temperature: 0.1,
      },
    });

    if (params.timeoutMs && params.timeoutMs > 0) {
      response = await Promise.race([
        callPromise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Gemini request timed out")), params.timeoutMs)
        ),
      ]);
    } else {
      response = await callPromise;
    }
  } catch (err) {
    return {
      data: null,
      tokensUsed: 0,
      model,
      skippedReason: err instanceof Error ? err.message : "Gemini API call failed",
    };
  }

  const usage = response.usageMetadata;
  const tokensUsed = usage?.totalTokenCount ?? 0;

  void recordProviderUsage({
    provider: params.providerKey,
    operation: params.operation,
    modelName: model,
    promptTokens: usage?.promptTokenCount ?? 0,
    candidatesTokens: usage?.candidatesTokenCount ?? 0,
    totalTokens: tokensUsed,
  }).catch(() => {});

  const rawText = response.text?.trim();
  if (!rawText) {
    return { data: null, tokensUsed, model, skippedReason: "Empty Gemini response" };
  }

  try {
    const parsed = JSON.parse(rawText) as T;
    return { data: parsed, tokensUsed, model };
  } catch {
    return { data: null, tokensUsed, model, skippedReason: "Invalid JSON output from model" };
  }
}
