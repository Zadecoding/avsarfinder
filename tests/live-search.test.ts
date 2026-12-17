import { afterEach, describe, expect, it, vi } from "vitest";
import * as providers from "@/lib/search/providers";
import { searchLiveOpportunitiesOnDemand } from "@/lib/search/live-search";
import { runProfileScopedBackgroundSync } from "@/lib/discovery/profile-sync";
import * as geminiClient from "@/lib/ai/gemini-client";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Zero-Crawling On-Demand Live Search", () => {
  it("fetches opportunities on demand for user query and returns direct apply URLs", async () => {
    const geminiCfgSpy = vi.spyOn(geminiClient, "isGeminiConfigured").mockReturnValue(false);
    const spy = vi.spyOn(providers, "runConfiguredWebSearch").mockResolvedValue({
      results: [
        {
          title: "Bihar 12th Pass Police Constable Recruitment 2026 | Official Portal",
          url: "https://csbc.bih.nic.in/apply-2026",
          canonicalUrl: "https://csbc.bih.nic.in/apply-2026",
          snippet: "12th pass candidates eligible. Age 18 to 25 years. Apply online.",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "csbc.bih.nic.in",
        },
      ],
      providersUsed: ["tavily"],
      errors: [],
    });

    const out = await searchLiveOpportunitiesOnDemand({
      rawQuery: "12th pass jobs Bihar",
      filters: { educationLevel: "12th", stateCode: "IN-BR" },
      profile: { educationLevel: "12th", stateCode: "IN-BR" },
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(out.results).toHaveLength(1);
    expect(out.results[0].opportunity.title).toBe(
      "Bihar 12th Pass Police Constable Recruitment 2026"
    );
    expect(out.results[0].opportunity.isEphemeralLiveResult).toBe(true);
    expect(out.results[0].opportunity.officialApplicationUrl).toBe(
      "https://csbc.bih.nic.in/apply-2026"
    );
    expect(out.results[0].opportunity.officialVerificationStatus).toBe(
      "OFFICIAL_SOURCE_FOUND"
    );
    spy.mockRestore();
    geminiCfgSpy.mockRestore();
  });

  it("generates profile-based searches for jobs, schemes, and scholarships without crawling", async () => {
    const geminiCfgSpy = vi.spyOn(geminiClient, "isGeminiConfigured").mockReturnValue(false);
    const spy = vi.spyOn(providers, "runConfiguredWebSearch").mockResolvedValue({
      results: [
        {
          title: "UP Post Matric Scholarship 2026",
          url: "https://scholarship.up.gov.in",
          canonicalUrl: "https://scholarship.up.gov.in",
          snippet: "Graduate and 12th pass students from Uttar Pradesh.",
          provider: "serper",
          isOfficialGovDomain: true,
          domain: "scholarship.up.gov.in",
        },
      ],
      providersUsed: ["serper"],
      errors: [],
    });

    const out = await searchLiveOpportunitiesOnDemand({
      profile: {
        educationLevel: "graduate",
        stateCode: "IN-UP",
        category: "General",
      },
    });

    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(3);
    expect(out.results[0].opportunity.opportunityType).toBe("scholarship");
    spy.mockRestore();
    geminiCfgSpy.mockRestore();
  });

  it("uses optional Gemini structured filtering when opted in, and strips junk deterministically with 0 Gemini tokens by default", async () => {
    vi.stubEnv("ENABLE_LIVE_GEMINI_FILTER", "true");
    const geminiCfgSpy = vi.spyOn(geminiClient, "isGeminiConfigured").mockReturnValue(true);
    const cacheSpy = vi.spyOn(geminiClient, "getCachedSearch").mockResolvedValue(null);
    const searchSpy = vi.spyOn(providers, "runConfiguredWebSearch").mockResolvedValue({
      results: [
        {
          title: "NSP Merit Scholarship Notice 2025",
          url: "https://scholarships.gov.in/merit-2025",
          canonicalUrl: "https://scholarships.gov.in/merit-2025",
          snippet: "Previous cycle merit scholarship notice for students.",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "scholarships.gov.in",
        },
        {
          title: "NSP Post Matric Scholarship 2026 - India.gov.in",
          url: "https://scholarships.gov.in/post-matric-2026",
          canonicalUrl: "https://scholarships.gov.in/post-matric-2026",
          snippet: "Post Matric scholarship for graduate and 12th students across India.",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "scholarships.gov.in",
        },
      ],
      providersUsed: ["tavily"],
      errors: [],
    });

    const geminiStructSpy = vi
      .spyOn(geminiClient, "geminiStructuredJson")
      .mockResolvedValue({
        data: {
          items: [
            {
              idx: 0,
              keep: false,
              cleanTitle: "NSP Merit Scholarship Notice 2025",
              cleanSummary: "Previous expired cycle.",
              opportunityType: "scholarship",
              relevanceScore: 5,
            },
            {
              idx: 1,
              keep: true,
              cleanTitle: "National Scholarship Portal Post Matric Scheme 2026",
              cleanSummary:
                "Central scholarship support for 12th pass and graduate students across India.",
              opportunityType: "scholarship",
              minEducationLevel: "12th",
              stateCode: "IN",
              relevanceScore: 95,
              matchReason: "Matches your graduate education profile in India.",
            },
          ],
        },
        tokensUsed: 320,
        model: "gemini-3.5-flash-lite",
      });

    const out = await searchLiveOpportunitiesOnDemand({
      rawQuery: "post matric scholarship india",
      profile: { educationLevel: "graduate" },
    });

    expect(out.results).toHaveLength(1);
    expect(out.results[0].opportunity.title).toBe(
      "National Scholarship Portal Post Matric Scheme 2026"
    );
    expect(out.results[0].opportunity.opportunityType).toBe("scholarship");
    expect(out.results[0].eligibility.summaryReason).toBe(
      "Matches your graduate education profile in India."
    );

    geminiCfgSpy.mockRestore();
    cacheSpy.mockRestore();
    searchSpy.mockRestore();
    geminiStructSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("filters out court docs, acts/rules, generic Notifications/Home pages, and cleans markdown # ## |---| with 0 Gemini tokens", async () => {
    const geminiStructSpy = vi.spyOn(geminiClient, "geminiStructuredJson");
    const searchSpy = vi.spyOn(providers, "runConfiguredWebSearch").mockResolvedValue({
      results: [
        {
          title: "SUBMISSIONS FOR THE STATE OF UTTAR PRADESH",
          url: "https://api.sci.gov.in/supremecourt/2025/order.pdf",
          canonicalUrl: "https://api.sci.gov.in/supremecourt/2025/order.pdf",
          snippet: "# SUBMISSIONS FOR THE STATE OF UTTAR PRADESH 122 posts",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "api.sci.gov.in",
        },
        {
          title: "Notifications",
          url: "https://invest.up.gov.in/en/notifications",
          canonicalUrl: "https://invest.up.gov.in/en/notifications",
          snippet: "Notifications",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "invest.up.gov.in",
        },
        {
          title: "PCS | Acts & Rules | E-Citizen | Department of Appointment",
          url: "https://niyuktionline.upsdc.gov.in/acts-rules",
          canonicalUrl: "https://niyuktionline.upsdc.gov.in/acts-rules",
          snippet: "# Department ## PCS ### Rules Applicable to the Provincial Civil services",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "niyuktionline.upsdc.gov.in",
        },
        {
          title: "UPPSC Combined State Engineering Services Recruitment 2026 | Official Portal",
          url: "https://uppsc.up.nic.in/advt/ces-2026",
          canonicalUrl: "https://uppsc.up.nic.in/advt/ces-2026",
          snippet: "# UPPSC Recruitment 2026 ## Eligibility |---|---| Graduate Engineer aged 21 to 40 years. Apply online before 25/01/2027.",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "uppsc.up.nic.in",
        },
      ],
      providersUsed: ["tavily"],
      errors: [],
    });

    const out = await searchLiveOpportunitiesOnDemand({
      rawQuery: "up engineering vacancy 2026",
      profile: { educationLevel: "graduate", stateCode: "IN-UP" },
    });

    expect(geminiStructSpy).not.toHaveBeenCalled();
    expect(out.results).toHaveLength(1);
    expect(out.results[0].opportunity.title).toBe(
      "UPPSC Combined State Engineering Services Recruitment 2026"
    );
    expect(out.results[0].opportunity.authorityName).toBe("Uttar Pradesh PSC (UPPSC)");
    expect(out.results[0].opportunity.summary).not.toContain("#");
    expect(out.results[0].opportunity.summary).not.toContain("|---|");

    searchSpy.mockRestore();
    geminiStructSpy.mockRestore();
  });
});

describe("Profile-Scoped Background Sync", () => {
  it("caps queries/pages, ignores unofficial or SSRF URLs, respects robots.txt, and uses zero Gemini tokens", async () => {
    const geminiSpy = vi.spyOn(geminiClient, "geminiStructuredJson");
    const groundingSpy = vi.spyOn(geminiClient, "geminiSearchGrounding");

    const searchFn = vi.fn().mockResolvedValue({
      results: [
        {
          title: "Private Blog Jobs",
          url: "https://private-blog.example.com/job",
          canonicalUrl: "https://private-blog.example.com/job",
          snippet: "Unofficial site",
          provider: "tavily",
          isOfficialGovDomain: false,
          domain: "private-blog.example.com",
        },
        {
          title: "Disallowed Official Path",
          url: "https://ssc.gov.in/private-admin",
          canonicalUrl: "https://ssc.gov.in/private-admin",
          snippet: "Blocked by robots.txt",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "ssc.gov.in",
        },
        {
          title: "SSRF Internal Redirect",
          url: "https://127.0.0.1.gov.in/internal",
          canonicalUrl: "https://127.0.0.1.gov.in/internal",
          snippet: "Blocked by SSRF",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "127.0.0.1.gov.in",
        },
        {
          title: "UPSSSC Graduate Combined Exam 2026",
          url: "https://upsssc.gov.in/notice-2026",
          canonicalUrl: "https://upsssc.gov.in/notice-2026",
          snippet: "Any Graduate from Uttar Pradesh aged 21 to 40 years can apply.",
          provider: "tavily",
          isOfficialGovDomain: true,
          domain: "upsssc.gov.in",
        },
      ],
      providersUsed: ["tavily"],
      errors: [],
    });

    const validateUrlFn = vi.fn().mockImplementation(async (rawUrl: string) => {
      if (rawUrl.includes("127.0.0.1")) {
        return { ok: false, reason: "Private IP rejected" };
      }
      return { ok: true, url: new URL(rawUrl) };
    });

    const robotsFn = vi.fn().mockImplementation(async (rawUrl: string) => {
      if (rawUrl.includes("private-admin")) {
        return { allowed: false, crawlDelayMs: 0, reason: "Disallowed by robots.txt" };
      }
      return { allowed: true, crawlDelayMs: 0 };
    });

    const rateLimitFn = vi.fn().mockResolvedValue(undefined);
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      finalUrl: "https://upsssc.gov.in/notice-2026",
      contentType: "text/html; charset=utf-8",
      text: `
        <html>
          <head><title>UPSSSC Graduate Recruitment 2026</title></head>
          <body>
            <h1>UPSSSC Combined Graduate Vacancy 2026</h1>
            <p>Qualification: Graduate. Age limit 21 to 40 years. Apply online at https://upsssc.gov.in/apply</p>
            <a href="https://upsssc.gov.in/apply">Apply Online Official Notification 2026</a>
          </body>
        </html>
      `,
    });

    const upsertFn = vi.fn().mockResolvedValue({
      opportunityId: "opp-123",
      created: true,
      updated: false,
      changedFields: [],
    });

    const matchFn = vi.fn().mockResolvedValue({
      usersProcessed: 1,
      matchesUpdated: 1,
      notificationsCreated: 1,
      status: "completed",
    });

    const result = await runProfileScopedBackgroundSync(
      "user-1",
      {
        educationLevel: "graduate",
        stateCode: "IN-UP",
        category: "General",
        preferredCategories: ["job"],
      },
      { maxQueries: 2, maxPages: 3, maxPdfs: 1 },
      {
        searchFn,
        validateUrlFn,
        robotsFn,
        rateLimitFn,
        fetchFn,
        upsertFn,
        matchFn,
        findRecentUrlsFn: async () => new Set<string>(),
      }
    );

    expect(result.queriesExecuted).toHaveLength(2);
    expect(result.urlsDiscovered).toBe(3); // Private blog filtered out
    expect(result.urlsInspected).toBe(1); // Disallowed robots & SSRF skipped
    expect(result.opportunitiesUpserted).toBe(1);
    expect(result.matchesUpdated).toBe(1);
    expect(result.notificationsCreated).toBe(1);
    expect(upsertFn).toHaveBeenCalledTimes(1);
    expect(matchFn).toHaveBeenCalledWith({
      triggerType: "opportunity_upsert",
      opportunityIds: ["opp-123"],
      userId: "user-1",
    });
    expect(geminiSpy).not.toHaveBeenCalled();
    expect(groundingSpy).not.toHaveBeenCalled();

    geminiSpy.mockRestore();
    groundingSpy.mockRestore();
  });
});
