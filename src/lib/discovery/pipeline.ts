import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { checkRobotsAllowed, enforceHostRateLimit } from "@/lib/security/robots";
import {
  canonicalizeUrl,
  isOfficialIndianGovDomain,
  safeFetch,
  validateOutboundUrl,
} from "@/lib/security/url-validator";
import { generateNationwideDiscoverySweep } from "@/lib/search/query-generator";
import { runConfiguredWebSearch } from "@/lib/search/providers";
import { evaluateEligibility } from "@/lib/eligibility/engine";
import {
  parseHtmlSourcePage,
  parseRssOrAtomFeed,
  parseSitemapXml,
  type ExtractedOpportunityCandidate,
} from "./parsers";
import { extractPdfFromUrl } from "./pdf-extractor";
import { fetchApiSetuEndpoint, fetchOgdIndiaOpportunities } from "./gov-apis";
import {
  computeAdaptiveCrawlMinutes,
  computeOpportunityHash,
  detectChangedFields,
  generateOpportunitySlug,
} from "./deduplicator";
import type { OpportunityRecord, UserQualificationProfile } from "@/types/domain";

export interface PipelineRunSummary {
  runId?: string;
  status: "completed" | "partial" | "failed" | "skipped";
  message: string;
  sourcesProcessed: number;
  sourcesDiscovered: number;
  opportunitiesFound: number;
  opportunitiesCreated: number;
  opportunitiesUpdated: number;
  opportunitiesExpired: number;
  errorsCount: number;
}

async function logIngestion(
  runId: string | undefined,
  level: "debug" | "info" | "warn" | "error",
  stage: string,
  message: string,
  sourceId?: string,
  details: Record<string, unknown> = {}
) {
  const admin = createAdminSupabaseClient();
  if (!admin || !runId) return;
  await admin.from("ingestion_logs").insert({
    run_id: runId,
    source_id: sourceId ?? null,
    level,
    stage,
    message,
    details,
  });
}

async function upsertDiscoveredCandidateSource(params: {
  url: string;
  title: string;
  snippet?: string;
  discoveredVia: string;
  fromSourceId?: string;
  query?: string;
  stateCode?: string;
  autoPromoteOfficial?: boolean;
}): Promise<{ discoveredNew: boolean; promotedSourceId?: string }> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { discoveredNew: false };

  const validation = await validateOutboundUrl(params.url);
  if (!validation.ok) return { discoveredNew: false };

  const canonical = canonicalizeUrl(params.url);
  const domainInfo = isOfficialIndianGovDomain(canonical);
  const confidence = domainInfo.isStrictGov ? 90 : domainInfo.isOfficial ? 75 : 40;

  const { data: existingSource } = await admin
    .from("opportunity_sources")
    .select("id")
    .eq("base_url", canonical)
    .maybeSingle();

  if (existingSource) {
    if (params.fromSourceId && params.fromSourceId !== existingSource.id) {
      await admin.from("source_relationships").upsert(
        {
          parent_source_id: params.fromSourceId,
          child_source_id: existingSource.id,
          relationship_type: "links_to",
        },
        { onConflict: "parent_source_id,child_source_id,relationship_type" }
      );
    }
    return { discoveredNew: false, promotedSourceId: existingSource.id };
  }

  let promotedSourceId: string | undefined;
  let status: "pending" | "promoted" = "pending";

  if (params.autoPromoteOfficial && domainInfo.isStrictGov) {
    const adapterType =
      canonical.endsWith(".xml") && canonical.includes("sitemap")
        ? "sitemap"
        : canonical.includes("rss") || canonical.includes("feed")
          ? "rss"
          : "html";

    const { data: promoted } = await admin
      .from("opportunity_sources")
      .upsert(
        {
          name: params.title || domainInfo.domain,
          base_url: canonical,
          normalized_domain: domainInfo.domain,
          authority_type: domainInfo.domain.endsWith(".ac.in")
            ? "university"
            : params.stateCode && params.stateCode !== "IN"
              ? "state_dept"
              : "central_ministry",
          state_code: params.stateCode ?? null,
          adapter_type: adapterType,
          discovery_method: params.discoveredVia,
          verification_status: "verified",
          is_official_gov_domain: true,
          is_active: true,
        },
        { onConflict: "base_url" }
      )
      .select("id")
      .single();

    if (promoted?.id) {
      promotedSourceId = promoted.id;
      status = "promoted";
      if (params.fromSourceId && params.fromSourceId !== promoted.id) {
        await admin.from("source_relationships").upsert(
          {
            parent_source_id: params.fromSourceId,
            child_source_id: promoted.id,
            relationship_type: "links_to",
          },
          { onConflict: "parent_source_id,child_source_id,relationship_type" }
        );
      }
    }
  }

  const { error } = await admin.from("discovered_sources").upsert(
    {
      candidate_url: canonical,
      normalized_domain: domainInfo.domain,
      title: params.title,
      snippet: params.snippet ?? null,
      discovered_via: params.discoveredVia,
      discovered_from_source_id: params.fromSourceId ?? null,
      discovery_query: params.query ?? null,
      inferred_state_code: params.stateCode ?? null,
      is_official_gov_domain: domainInfo.isOfficial,
      confidence_score: confidence,
      status,
      promoted_source_id: promotedSourceId ?? null,
    },
    { onConflict: "candidate_url", ignoreDuplicates: true }
  );

  return { discoveredNew: !error, promotedSourceId };
}

async function persistOpportunityCandidate(
  candidate: ExtractedOpportunityCandidate,
  sourceId?: string
): Promise<{ created: boolean; updated: boolean; opportunityId?: string }> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { created: false, updated: false };

  const contentHash = computeOpportunityHash(candidate);
  const { data: existing } = await admin
    .from("opportunities")
    .select("id, slug, title, summary, application_deadline, pdf_url, official_notification_url, content_hash, version, status")
    .eq("canonical_url", candidate.canonicalUrl)
    .maybeSingle();

  const domainCheck = isOfficialIndianGovDomain(candidate.canonicalUrl);
  const verificationStatus = domainCheck.isStrictGov ? "verified" : "pending";

  if (!existing) {
    const slug = generateOpportunitySlug(candidate.title, candidate.canonicalUrl);
    const isExpired =
      candidate.applicationDeadline &&
      new Date(candidate.applicationDeadline).getTime() < Date.now();

    const { data: inserted, error } = await admin
      .from("opportunities")
      .insert({
        slug,
        title: candidate.title,
        summary: candidate.summary,
        description: candidate.summary,
        opportunity_type: candidate.opportunityType,
        source_id: sourceId ?? null,
        source_url: candidate.sourceUrl,
        canonical_url: candidate.canonicalUrl,
        official_notification_url: candidate.officialNotificationUrl ?? candidate.sourceUrl,
        pdf_url: candidate.pdfUrl ?? null,
        authority_name: candidate.authorityName,
        state_code: candidate.stateCode ?? null,
        is_national: candidate.isNational,
        status: isExpired ? "expired" : "newly_discovered",
        verification_status: verificationStatus,
        language: candidate.language,
        published_at: candidate.publishedAt ?? new Date().toISOString(),
        application_deadline: candidate.applicationDeadline ?? null,
        last_checked_at: new Date().toISOString(),
        last_updated_at: new Date().toISOString(),
        content_hash: contentHash,
        version: 1,
        raw_metadata: candidate.rawMetadata ?? {},
      })
      .select("id")
      .single();

    if (error || !inserted) return { created: false, updated: false };

    if (candidate.eligibilityHints) {
      const h = candidate.eligibilityHints;
      await admin.from("eligibility_rules").upsert(
        {
          opportunity_id: inserted.id,
          min_age: h.minAge ?? null,
          max_age: h.maxAge ?? null,
          age_relaxation_rules: h.ageRelaxationRules ?? {},
          min_education_level: h.minEducationLevel ?? null,
          accepted_education_levels: h.acceptedEducationLevels ?? [],
          accepted_degrees: h.acceptedDegrees ?? [],
          accepted_streams: h.acceptedStreams ?? [],
          min_percentage: h.minPercentage ?? null,
          allowed_categories: h.allowedCategories ?? [],
          allowed_genders: h.allowedGenders ?? [],
          domicile_required: h.domicileRequired ?? false,
          eligible_states: h.eligibleStates ?? [],
          max_family_income: h.maxFamilyIncome ?? null,
          min_experience_years: h.minExperienceYears ?? 0,
          other_conditions: h.otherConditions ?? [],
          rule_source_excerpt: h.ruleSourceExcerpt ?? null,
          confidence_score: h.confidenceScore ?? 0,
        },
        { onConflict: "opportunity_id" }
      );
    }

    return { created: true, updated: false, opportunityId: inserted.id };
  }

  // Existing record: check for content change
  if (existing.content_hash !== contentHash) {
    const changedFields = detectChangedFields(existing, candidate);
    const nextVersion = (existing.version ?? 1) + 1;

    await admin.from("opportunity_versions").insert({
      opportunity_id: existing.id,
      version_number: existing.version ?? 1,
      content_hash: existing.content_hash,
      changed_fields: changedFields,
      snapshot: existing,
    });

    await admin
      .from("opportunities")
      .update({
        title: candidate.title,
        summary: candidate.summary,
        pdf_url: candidate.pdfUrl ?? existing.pdf_url,
        application_deadline: candidate.applicationDeadline ?? existing.application_deadline,
        status: "recently_updated",
        last_checked_at: new Date().toISOString(),
        last_updated_at: new Date().toISOString(),
        content_hash: contentHash,
        version: nextVersion,
      })
      .eq("id", existing.id);

    return { created: false, updated: true, opportunityId: existing.id };
  }

  // Unchanged: just touch last_checked_at
  await admin
    .from("opportunities")
    .update({ last_checked_at: new Date().toISOString() })
    .eq("id", existing.id);

  return { created: false, updated: false, opportunityId: existing.id };
}

async function notifyMatchingUsers(opportunityIds: string[]) {
  if (opportunityIds.length === 0) return;
  const admin = createAdminSupabaseClient();
  if (!admin) return;

  const { data: opportunities } = await admin
    .from("opportunities")
    .select("*, eligibility_rules(*)")
    .in("id", opportunityIds.slice(0, 20));

  const { data: userQuals } = await admin
    .from("user_qualifications")
    .select("*")
    .limit(500);

  if (!opportunities || !userQuals) return;

  const notificationsToInsert: {
    user_id: string;
    opportunity_id: string;
    type: string;
    title: string;
    message: string;
  }[] = [];

  for (const row of opportunities) {
    const rule = Array.isArray(row.eligibility_rules)
      ? row.eligibility_rules[0]
      : row.eligibility_rules;

    const opp: OpportunityRecord = {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      description: row.description,
      opportunityType: row.opportunity_type,
      sourceUrl: row.source_url,
      canonicalUrl: row.canonical_url,
      authorityName: row.authority_name,
      stateCode: row.state_code,
      isNational: row.is_national,
      status: row.status,
      verificationStatus: row.verification_status,
      language: row.language,
      lastCheckedAt: row.last_checked_at,
      lastUpdatedAt: row.last_updated_at,
      contentHash: row.content_hash,
      version: row.version,
      eligibilityRules: rule
        ? {
            minAge: rule.min_age,
            maxAge: rule.max_age,
            ageRelaxationRules: rule.age_relaxation_rules,
            minEducationLevel: rule.min_education_level,
            acceptedEducationLevels: rule.accepted_education_levels,
            acceptedDegrees: rule.accepted_degrees,
            acceptedStreams: rule.accepted_streams,
            minPercentage: rule.min_percentage,
            allowedCategories: rule.allowed_categories,
            allowedGenders: rule.allowed_genders,
            domicileRequired: rule.domicile_required,
            eligibleStates: rule.eligible_states,
            maxFamilyIncome: rule.max_family_income,
            minExperienceYears: rule.min_experience_years,
          }
        : null,
    };

    for (const uq of userQuals) {
      const profile: UserQualificationProfile = {
        userId: uq.user_id,
        dateOfBirth: uq.date_of_birth,
        stateCode: uq.state_code,
        educationLevel: uq.education_level,
        stream: uq.stream,
        degree: uq.degree,
        percentage: uq.percentage,
        category: uq.category,
        gender: uq.gender,
        familyIncomeAnnual: uq.family_income_annual,
        workExperienceYears: uq.work_experience_years,
        isDomicileVerified: uq.is_domicile_verified,
      };
      const evalResult = evaluateEligibility(opp, profile);
      if (evalResult.overallStatus === "eligible") {
        notificationsToInsert.push({
          user_id: uq.user_id,
          opportunity_id: opp.id,
          type: "new_match",
          title: `New Eligible Match: ${opp.title}`,
          message: evalResult.summaryReason,
        });
      }
    }
  }

  if (notificationsToInsert.length > 0) {
    await admin.from("notifications").insert(notificationsToInsert.slice(0, 200));
  }
}

export async function runSourceDiscoverySweep(options: {
  triggerSource?: string;
  batchSize?: number;
  offset?: number;
  autoPromoteOfficial?: boolean;
} = {}): Promise<PipelineRunSummary> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      status: "skipped",
      message: "Supabase service role credentials are not configured.",
      sourcesProcessed: 0,
      sourcesDiscovered: 0,
      opportunitiesFound: 0,
      opportunitiesCreated: 0,
      opportunitiesUpdated: 0,
      opportunitiesExpired: 0,
      errorsCount: 0,
    };
  }

  const { data: runRow } = await admin
    .from("ingestion_runs")
    .insert({
      run_type: "source_discovery",
      trigger_source: options.triggerSource ?? "system",
      status: "running",
    })
    .select("id")
    .single();

  const runId = runRow?.id as string | undefined;
  let sourcesDiscovered = 0;
  let errorsCount = 0;

  try {
    const queries = generateNationwideDiscoverySweep(
      options.offset ?? Math.floor(Date.now() / (1000 * 60 * 60)) % 80,
      options.batchSize ?? 6
    );

    for (const q of queries) {
      const searchRes = await runConfiguredWebSearch(q.query, 8);
      for (const err of searchRes.errors) {
        errorsCount++;
        await logIngestion(runId, "warn", "discovery", `Search provider ${err.provider} error: ${err.error}`);
      }

      for (const item of searchRes.results) {
        try {
          const rootUrl = new URL(item.canonicalUrl).origin;
          const res = await upsertDiscoveredCandidateSource({
            url: rootUrl,
            title: item.title,
            snippet: item.snippet,
            discoveredVia: "search_api",
            query: q.query,
            stateCode: q.stateCode,
            autoPromoteOfficial: options.autoPromoteOfficial ?? true,
          });
          if (res.discoveredNew) sourcesDiscovered++;
        } catch {
          // ignore malformed origin
        }
      }
    }

    await admin
      .from("ingestion_runs")
      .update({
        status: errorsCount > 0 ? "partial" : "completed",
        completed_at: new Date().toISOString(),
        sources_discovered: sourcesDiscovered,
        errors_count: errorsCount,
      })
      .eq("id", runId);

    return {
      runId,
      status: "completed",
      message: `Discovery sweep completed. Discovered ${sourcesDiscovered} new candidate source(s).`,
      sourcesProcessed: queries.length,
      sourcesDiscovered,
      opportunitiesFound: 0,
      opportunitiesCreated: 0,
      opportunitiesUpdated: 0,
      opportunitiesExpired: 0,
      errorsCount,
    };
  } catch (err) {
    errorsCount++;
    await logIngestion(
      runId,
      "error",
      "discovery",
      err instanceof Error ? err.message : "Discovery sweep failed"
    );
    await admin
      .from("ingestion_runs")
      .update({
        status: "failed",
        completed_at: new Date().toISOString(),
        errors_count: errorsCount,
      })
      .eq("id", runId);

    return {
      runId,
      status: "failed",
      message: err instanceof Error ? err.message : "Discovery sweep failed",
      sourcesProcessed: 0,
      sourcesDiscovered,
      opportunitiesFound: 0,
      opportunitiesCreated: 0,
      opportunitiesUpdated: 0,
      opportunitiesExpired: 0,
      errorsCount,
    };
  }
}

export async function runIngestionPipeline(options: {
  triggerSource?: string;
  sourceId?: string;
  maxSources?: number;
} = {}): Promise<PipelineRunSummary> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      status: "skipped",
      message: "Supabase service role credentials are not configured.",
      sourcesProcessed: 0,
      sourcesDiscovered: 0,
      opportunitiesFound: 0,
      opportunitiesCreated: 0,
      opportunitiesUpdated: 0,
      opportunitiesExpired: 0,
      errorsCount: 0,
    };
  }

  const { data: runRow } = await admin
    .from("ingestion_runs")
    .insert({
      run_type: options.sourceId ? "manual_source" : "scheduled_crawl",
      trigger_source: options.triggerSource ?? "system",
      status: "running",
    })
    .select("id")
    .single();

  const runId = runRow?.id as string | undefined;

  let sourcesProcessed = 0;
  let sourcesDiscovered = 0;
  let opportunitiesFound = 0;
  let opportunitiesCreated = 0;
  let opportunitiesUpdated = 0;
  let opportunitiesExpired = 0;
  let errorsCount = 0;
  const newlyCreatedIds: string[] = [];

  try {
    // 1. Expiry monitoring sweep
    const { data: expiredRows } = await admin
      .from("opportunities")
      .update({ status: "expired", last_checked_at: new Date().toISOString() })
      .lt("application_deadline", new Date().toISOString())
      .neq("status", "expired")
      .select("id");
    opportunitiesExpired = expiredRows?.length ?? 0;

    // 2. Fetch due sources (no arbitrary total catalogue cap — processes a clean batch per run)
    let sourceQuery = admin
      .from("opportunity_sources")
      .select("*")
      .eq("is_active", true);

    if (options.sourceId) {
      sourceQuery = sourceQuery.eq("id", options.sourceId);
    } else {
      sourceQuery = sourceQuery
        .lte("next_crawl_at", new Date().toISOString())
        .order("priority_score", { ascending: false })
        .order("next_crawl_at", { ascending: true })
        .limit(options.maxSources ?? 15);
    }

    const { data: sources } = await sourceQuery;

    for (const source of sources ?? []) {
      sourcesProcessed++;
      const targetUrl =
        source.feed_url || source.sitemap_url || source.api_endpoint || source.base_url;

      try {
        let candidates: ExtractedOpportunityCandidate[] = [];

        if (source.adapter_type === "ogd_india") {
          candidates = await fetchOgdIndiaOpportunities(
            source.metadata?.resourceId as string | undefined,
            source.name
          );
        } else if (source.adapter_type === "api_setu") {
          candidates = await fetchApiSetuEndpoint(targetUrl, source.name);
        } else {
          // Web/Feed/Sitemap crawl with SSRF, robots.txt, and rate-limit enforcement
          const urlCheck = await validateOutboundUrl(targetUrl);
          if (!urlCheck.ok) {
            throw new Error(`SSRF blocked: ${urlCheck.reason}`);
          }

          const robots = await checkRobotsAllowed(targetUrl);
          if (!robots.allowed) {
            await logIngestion(runId, "info", "robots_check", robots.reason ?? "Disallowed by robots.txt", source.id);
            await admin
              .from("opportunity_sources")
              .update({
                robots_txt_policy: { checked: true, allowed: false, reason: robots.reason },
                last_crawled_at: new Date().toISOString(),
                next_crawl_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
              })
              .eq("id", source.id);
            continue;
          }

          await enforceHostRateLimit(urlCheck.url!.hostname, robots.crawlDelayMs);
          const fetched = await safeFetch(targetUrl, {
            headers: {
              ...(source.etag ? { "If-None-Match": source.etag } : {}),
            },
          });

          if (!fetched.ok) {
            if (fetched.status === 304) {
              await logIngestion(runId, "debug", "fetch", "304 Not Modified", source.id);
              continue;
            }
            throw new Error(fetched.error || `Fetch failed (${fetched.blockedReason})`);
          }

          const bodyText = fetched.text ?? "";
          let parsed;
          if (source.adapter_type === "rss" || source.adapter_type === "atom" || fetched.contentType.includes("rss") || fetched.contentType.includes("atom")) {
            parsed = parseRssOrAtomFeed(bodyText, fetched.finalUrl, source.name, source.state_code);
          } else if (source.adapter_type === "sitemap" || fetched.finalUrl.endsWith(".xml")) {
            parsed = parseSitemapXml(bodyText, fetched.finalUrl, source.name, source.state_code);
          } else {
            parsed = parseHtmlSourcePage(bodyText, fetched.finalUrl, source.name, source.state_code);
          }

          candidates = parsed.opportunities;

          // Register outbound discovered sources for graph expansion
          for (const outbound of parsed.outboundSources.slice(0, 20)) {
            const disc = await upsertDiscoveredCandidateSource({
              url: outbound.url,
              title: outbound.title,
              discoveredVia: outbound.relationshipType === "portal_to_rss" ? "rss" : "outbound_link",
              fromSourceId: source.id,
              stateCode: source.state_code ?? undefined,
              autoPromoteOfficial: true,
            });
            if (disc.discoveredNew) sourcesDiscovered++;
          }
        }

        // Enrich up to 4 PDFs per source per run to respect serverless timeouts
        let pdfsParsed = 0;
        for (const cand of candidates.slice(0, 30)) {
          if (cand.pdfUrl && pdfsParsed < 4) {
            pdfsParsed++;
            const pdfData = await extractPdfFromUrl(cand.pdfUrl);
            if (pdfData) {
              cand.language = pdfData.language;
              cand.eligibilityHints = { ...cand.eligibilityHints, ...pdfData.eligibilityHints };
              if (!cand.applicationDeadline && pdfData.detectedDeadline) {
                cand.applicationDeadline = new Date(pdfData.detectedDeadline).toISOString();
              }
            }
          }

          opportunitiesFound++;
          const persisted = await persistOpportunityCandidate(cand, source.id);
          if (persisted.created) {
            opportunitiesCreated++;
            if (persisted.opportunityId) newlyCreatedIds.push(persisted.opportunityId);
          }
          if (persisted.updated) {
            opportunitiesUpdated++;
          }
        }

        const hasImminent = candidates.some(
          (c) =>
            c.applicationDeadline &&
            new Date(c.applicationDeadline).getTime() - Date.now() < 5 * 86400 * 1000
        );
        const nextMins = computeAdaptiveCrawlMinutes({
          baseFrequencyMinutes: source.crawl_frequency_minutes ?? 360,
          consecutiveFailures: 0,
          opportunitiesFound: candidates.length,
          hasImminentDeadline: hasImminent,
        });

        await admin
          .from("opportunity_sources")
          .update({
            last_crawled_at: new Date().toISOString(),
            last_success_at: new Date().toISOString(),
            next_crawl_at: new Date(Date.now() + nextMins * 60 * 1000).toISOString(),
            consecutive_failures: 0,
            last_error: null,
            reliability_score: Math.min(100, Number(source.reliability_score ?? 100) + 1),
          })
          .eq("id", source.id);

        await logIngestion(
          runId,
          "info",
          "persist",
          `Processed ${source.name}: ${candidates.length} candidates`,
          source.id
        );
      } catch (err) {
        errorsCount++;
        const nextFails = (source.consecutive_failures ?? 0) + 1;
        const errMsg = err instanceof Error ? err.message : "Unknown source error";
        const nextMins = computeAdaptiveCrawlMinutes({
          baseFrequencyMinutes: source.crawl_frequency_minutes ?? 360,
          consecutiveFailures: nextFails,
          opportunitiesFound: 0,
          hasImminentDeadline: false,
        });

        await admin
          .from("opportunity_sources")
          .update({
            last_crawled_at: new Date().toISOString(),
            next_crawl_at: new Date(Date.now() + nextMins * 60 * 1000).toISOString(),
            failure_count: (source.failure_count ?? 0) + 1,
            consecutive_failures: nextFails,
            last_error: errMsg,
            reliability_score: Math.max(10, Number(source.reliability_score ?? 100) - 5),
          })
          .eq("id", source.id);

        await logIngestion(runId, "error", "fetch", errMsg, source.id);
      }
    }

    await notifyMatchingUsers(newlyCreatedIds);

    const finalStatus =
      errorsCount > 0 && sourcesProcessed === errorsCount
        ? "failed"
        : errorsCount > 0
          ? "partial"
          : "completed";

    await admin
      .from("ingestion_runs")
      .update({
        status: finalStatus,
        completed_at: new Date().toISOString(),
        sources_processed: sourcesProcessed,
        sources_discovered: sourcesDiscovered,
        opportunities_found: opportunitiesFound,
        opportunities_created: opportunitiesCreated,
        opportunities_updated: opportunitiesUpdated,
        opportunities_expired: opportunitiesExpired,
        errors_count: errorsCount,
      })
      .eq("id", runId);

    return {
      runId,
      status: finalStatus,
      message: `Processed ${sourcesProcessed} source(s); created ${opportunitiesCreated}, updated ${opportunitiesUpdated}, expired ${opportunitiesExpired}.`,
      sourcesProcessed,
      sourcesDiscovered,
      opportunitiesFound,
      opportunitiesCreated,
      opportunitiesUpdated,
      opportunitiesExpired,
      errorsCount,
    };
  } catch (err) {
    errorsCount++;
    await admin
      .from("ingestion_runs")
      .update({
        status: "failed",
        completed_at: new Date().toISOString(),
        errors_count: errorsCount,
      })
      .eq("id", runId);

    return {
      runId,
      status: "failed",
      message: err instanceof Error ? err.message : "Pipeline failed",
      sourcesProcessed,
      sourcesDiscovered,
      opportunitiesFound,
      opportunitiesCreated,
      opportunitiesUpdated,
      opportunitiesExpired,
      errorsCount,
    };
  }
}
