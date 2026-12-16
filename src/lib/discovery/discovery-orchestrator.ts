import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { checkRobotsAllowed, enforceHostRateLimit } from "@/lib/security/robots";
import { safeFetch, validateOutboundUrl } from "@/lib/security/url-validator";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import { runConfiguredWebSearch } from "@/lib/search/providers";
import { runIncrementalMatching } from "@/lib/matching/matching-orchestrator";
import { generateSystemADiscoveryQueries } from "./query-generator";
import { registerDiscoveredSource } from "./source-discovery";
import { runAiExtractionPipeline } from "./extraction-pipeline";
import { upsertOpportunityWithHistory } from "./storage";
import { runDeadlineMonitor } from "./deadline-monitor";
import { runUpdateMonitor } from "./update-monitor";
import {
  claimDueBackgroundJobs,
  completeBackgroundJob,
  enqueueBackgroundJob,
  failBackgroundJob,
} from "./job-queue";
import { extractPdfFromUrl, inferOpportunityType } from "./pdf-extractor";
import type { ExtractedOpportunityCandidate } from "./parsers";

export interface SystemADiscoveryReport {
  runId?: string;
  status: "completed" | "partial" | "failed" | "skipped";
  message: string;
  queriesExecuted: number;
  providersUsed: string[];
  sourcesDiscovered: number;
  opportunitiesFound: number;
  opportunitiesCreated: number;
  opportunitiesUpdated: number;
  matchingTriggeredCount: number;
  errorsCount: number;
}

/**
 * System A End-to-End Discovery Orchestrator:
 * Gemini + Google Search grounding + Tavily + Official Sources
 * -> Source Discovery -> AI Extraction -> Deduplication -> Verification -> Storage
 * -> Enqueues System B Incremental Matching
 */
export async function runSystemADiscoveryOrchestrator(options: {
  triggerSource?: string;
  batchSize?: number;
  offset?: number;
} = {}): Promise<SystemADiscoveryReport> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      status: "skipped",
      message: "Supabase service role credentials are not configured.",
      queriesExecuted: 0,
      providersUsed: [],
      sourcesDiscovered: 0,
      opportunitiesFound: 0,
      opportunitiesCreated: 0,
      opportunitiesUpdated: 0,
      matchingTriggeredCount: 0,
      errorsCount: 0,
    };
  }

  // Prevent duplicate concurrent discovery runs within the same 10-minute window
  const slotKey = `discovery_sweep_${Math.floor(Date.now() / (10 * 60 * 1000))}`;
  const jobEnqueue = await enqueueBackgroundJob({
    jobType: "discovery_sweep",
    idempotencyKey: options.triggerSource?.startsWith("admin:") ? undefined : slotKey,
    payload: options,
    priority: 80,
  });

  const { data: runRow } = await admin
    .from("ingestion_runs")
    .insert({
      run_type: "system_a_ai_discovery",
      trigger_source: options.triggerSource ?? "system_a",
      status: "running",
    })
    .select("id")
    .single();

  const runId = runRow?.id as string | undefined;
  const providersSet = new Set<string>();
  let sourcesDiscovered = 0;
  let opportunitiesFound = 0;
  let opportunitiesCreated = 0;
  let opportunitiesUpdated = 0;
  let errorsCount = 0;
  const impactedOpportunityIds: string[] = [];

  try {
    const queries = generateSystemADiscoveryQueries({
      offset: options.offset ?? Math.floor(Date.now() / (1000 * 60 * 60)) % 90,
      batchSize: options.batchSize ?? 6,
      prioritizeRecent: true,
    });

    for (const q of queries) {
      const searchRes = await runConfiguredWebSearch(q.query, 6);
      searchRes.providersUsed.forEach((p) => providersSet.add(p));
      errorsCount += searchRes.errors.length;

      for (const item of searchRes.results.slice(0, 6)) {
        try {
          const origin = new URL(item.canonicalUrl).origin;
          const reg = await registerDiscoveredSource({
            url: origin,
            title: item.title,
            snippet: item.snippet,
            discoveredVia: item.provider,
            query: q.query,
            stateCode: q.stateCode,
            autoPromoteOfficial: true,
          });
          if (reg.discoveredNew) sourcesDiscovered++;

          // Fetch & extract candidate page/PDF safely when URL passes SSRF + robots
          const urlCheck = await validateOutboundUrl(item.canonicalUrl);
          if (!urlCheck.ok || !urlCheck.url) continue;

          const robots = await checkRobotsAllowed(item.canonicalUrl);
          if (!robots.allowed) continue;

          await enforceHostRateLimit(urlCheck.url.hostname, Math.min(robots.crawlDelayMs, 1500));

          let pageText = item.snippet;
          const isPdf = item.canonicalUrl.toLowerCase().endsWith(".pdf");

          if (isPdf) {
            const pdfSignals = await extractPdfFromUrl(item.canonicalUrl);
            if (pdfSignals?.text) pageText = pdfSignals.text;
          } else {
            const fetched = await safeFetch(item.canonicalUrl, {
              timeoutMs: 10000,
              maxBytes: 1024 * 1024,
            });
            if (fetched.ok && fetched.text) {
              pageText = sanitizeUntrustedText(fetched.text, 16000);
            }
          }

          const extraction = await runAiExtractionPipeline({
            sourceUrl: item.canonicalUrl,
            rawTitle: item.title,
            rawText: `${item.title}\n${item.snippet}\n${pageText}`,
            authorityFallback: item.domain,
          });

          const candidate: ExtractedOpportunityCandidate = {
            title: extraction.structured.opportunityTitle || item.title,
            summary: item.snippet || pageText.slice(0, 400),
            sourceUrl: item.url,
            canonicalUrl: item.canonicalUrl,
            officialNotificationUrl:
              extraction.structured.officialNotificationUrl || item.canonicalUrl,
            pdfUrl: isPdf ? item.canonicalUrl : undefined,
            authorityName:
              extraction.structured.departmentAndOrganization || item.domain,
            stateCode: q.stateCode,
            isNational: q.stateCode === "IN",
            opportunityType:
              extraction.structured.opportunityCategory ||
              inferOpportunityType(item.title, item.snippet),
            applicationDeadline: extraction.structured.lastApplicationDate
              ? new Date(extraction.structured.lastApplicationDate).toISOString()
              : undefined,
            language: "en",
            eligibilityHints: extraction.eligibilityHints,
            rawMetadata: {
              discoveredByProvider: item.provider,
              query: q.query,
              usedGeminiExtraction: extraction.usedGemini,
            },
          };

          opportunitiesFound++;
          const persisted = await upsertOpportunityWithHistory(candidate, {
            sourceId: reg.promotedSourceId,
            aiExtracted: extraction.structured,
            probeVerification: false,
          });

          if (persisted.created) opportunitiesCreated++;
          if (persisted.updated) opportunitiesUpdated++;
          if ((persisted.created || persisted.updated) && persisted.opportunityId) {
            impactedOpportunityIds.push(persisted.opportunityId);
          }
        } catch {
          errorsCount++;
        }
      }
    }

    // Trigger System B incremental matching ONLY for newly discovered/updated opportunities
    let matchingTriggeredCount = 0;
    if (impactedOpportunityIds.length > 0) {
      const matchRes = await runIncrementalMatching({
        triggerType: "opportunity_upsert",
        opportunityIds: impactedOpportunityIds,
      });
      matchingTriggeredCount = matchRes.matchesUpdated;
    }

    if (runId) {
      await admin
        .from("ingestion_runs")
        .update({
          status: errorsCount > 0 ? "partial" : "completed",
          completed_at: new Date().toISOString(),
          sources_processed: queries.length,
          sources_discovered: sourcesDiscovered,
          opportunities_found: opportunitiesFound,
          opportunities_created: opportunitiesCreated,
          opportunities_updated: opportunitiesUpdated,
          errors_count: errorsCount,
          stats: { providersUsed: Array.from(providersSet) },
        })
        .eq("id", runId);
    }

    if (jobEnqueue.jobId) {
      await completeBackgroundJob(jobEnqueue.jobId, {
        sourcesDiscovered,
        opportunitiesCreated,
        opportunitiesUpdated,
      });
    }

    return {
      runId,
      status: errorsCount > 0 ? "partial" : "completed",
      message: `System A discovery complete. Providers: ${
        Array.from(providersSet).join(", ") || "none configured"
      }. Created ${opportunitiesCreated}, updated ${opportunitiesUpdated}, discovered ${sourcesDiscovered} source(s).`,
      queriesExecuted: queries.length,
      providersUsed: Array.from(providersSet),
      sourcesDiscovered,
      opportunitiesFound,
      opportunitiesCreated,
      opportunitiesUpdated,
      matchingTriggeredCount,
      errorsCount,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "System A discovery failed";
    if (runId) {
      await admin
        .from("ingestion_runs")
        .update({
          status: "failed",
          completed_at: new Date().toISOString(),
          errors_count: errorsCount + 1,
        })
        .eq("id", runId);
    }
    return {
      runId,
      status: "failed",
      message: msg,
      queriesExecuted: 0,
      providersUsed: Array.from(providersSet),
      sourcesDiscovered,
      opportunitiesFound,
      opportunitiesCreated,
      opportunitiesUpdated,
      matchingTriggeredCount: 0,
      errorsCount: errorsCount + 1,
    };
  }
}

export async function runSystemAMonitorCycle(): Promise<{
  expiredCount: number;
  closingSoonCount: number;
  recheckedCount: number;
  updatedCount: number;
  jobsProcessed: number;
}> {
  const [deadlineRes, updateRes] = await Promise.all([
    runDeadlineMonitor(),
    runUpdateMonitor(8),
  ]);

  const dueJobs = await claimDueBackgroundJobs(5);
  let jobsProcessed = 0;

  for (const job of dueJobs) {
    try {
      if (job.job_type === "deadline_monitor") {
        const res = await runDeadlineMonitor();
        await completeBackgroundJob(job.id, { ...res });
      } else if (job.job_type === "update_monitor") {
        const res = await runUpdateMonitor(8);
        await completeBackgroundJob(job.id, { ...res });
      } else if (job.job_type === "user_matching") {
        const res = await runIncrementalMatching({
          triggerType: "scheduled_reconcile",
          userId: typeof job.payload.userId === "string" ? job.payload.userId : undefined,
        });
        await completeBackgroundJob(job.id, { ...res });
      } else {
        await completeBackgroundJob(job.id, { acknowledged: true });
      }
      jobsProcessed++;
    } catch (err) {
      await failBackgroundJob(
        job,
        err instanceof Error ? err.message : "Background job failed"
      );
    }
  }

  return {
    expiredCount: deadlineRes.expiredCount,
    closingSoonCount: deadlineRes.closingSoonCount,
    recheckedCount: updateRes.checkedCount,
    updatedCount: updateRes.updatedCount,
    jobsProcessed,
  };
}
