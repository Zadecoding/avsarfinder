import crypto from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { safeFetch } from "@/lib/security/url-validator";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import { runAiExtractionPipeline } from "./extraction-pipeline";
import { verifyOpportunityRecord } from "./verification-engine";

export interface UpdateMonitorResult {
  checkedCount: number;
  updatedCount: number;
  withdrawnCount: number;
  unavailableCount: number;
}

/**
 * System A5: Update & Change Monitor.
 * Periodically rechecks important official notifications, compares latest extracted
 * snapshot against stored version, and records differences cleanly.
 */
export async function runUpdateMonitor(limit = 10): Promise<UpdateMonitorResult> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return { checkedCount: 0, updatedCount: 0, withdrawnCount: 0, unavailableCount: 0 };
  }

  const staleThreshold = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const { data: opps } = await admin
    .from("opportunities")
    .select("*")
    .neq("status", "expired")
    .lt("last_checked_at", staleThreshold)
    .order("last_checked_at", { ascending: true })
    .limit(limit);

  let checkedCount = 0;
  let updatedCount = 0;
  let withdrawnCount = 0;
  let unavailableCount = 0;

  for (const opp of opps ?? []) {
    checkedCount++;
    const targetUrl = (opp.official_notification_url || opp.source_url) as string;
    const fetched = await safeFetch(targetUrl, { timeoutMs: 12000, maxBytes: 1024 * 1024 });

    if (!fetched.ok) {
      unavailableCount++;
      await verifyOpportunityRecord({
        opportunityId: opp.id,
        previousStatus: opp.official_verification_status,
        sourceUrl: opp.source_url,
        officialNotificationUrl: opp.official_notification_url,
        applicationDeadline: opp.application_deadline,
        probeRemote: false,
      });
      await admin
        .from("opportunities")
        .update({
          last_checked_at: new Date().toISOString(),
          official_verification_status: "SOURCE_UNAVAILABLE",
        })
        .eq("id", opp.id);
      continue;
    }

    const pageText = sanitizeUntrustedText(fetched.text ?? "", 16000);
    const pageHash = crypto
      .createHash("sha256")
      .update(`${opp.title}:${pageText.slice(0, 6000)}`)
      .digest("hex");

    if (pageText.length > 80 && pageHash !== opp.content_hash) {
      const extracted = await runAiExtractionPipeline({
        sourceUrl: targetUrl,
        rawTitle: opp.title,
        rawText: pageText,
        authorityFallback: opp.authority_name,
      });

      const ver = await verifyOpportunityRecord({
        opportunityId: opp.id,
        previousStatus: opp.official_verification_status,
        sourceUrl: opp.source_url,
        officialNotificationUrl: extracted.structured.officialNotificationUrl || targetUrl,
        officialApplicationUrl: extracted.structured.officialApplicationUrl,
        applicationDeadline: extracted.structured.lastApplicationDate || opp.application_deadline,
        title: extracted.structured.opportunityTitle || opp.title,
        summary: pageText.slice(0, 800),
        probeRemote: false,
      });

      if (ver.isWithdrawn) withdrawnCount++;

      await admin.from("opportunity_versions").insert({
        opportunity_id: opp.id,
        version_number: opp.version ?? 1,
        content_hash: opp.content_hash,
        changed_fields: ["recheck_content_diff"],
        snapshot: opp,
      });

      await admin
        .from("opportunities")
        .update({
          title: extracted.structured.opportunityTitle || opp.title,
          application_deadline: extracted.structured.lastApplicationDate
            ? new Date(extracted.structured.lastApplicationDate).toISOString()
            : opp.application_deadline,
          official_application_url:
            extracted.structured.officialApplicationUrl || opp.official_application_url,
          ai_extracted_data: extracted.structured,
          status: ver.isWithdrawn || ver.isExpired ? "expired" : "recently_updated",
          official_verification_status: ver.status,
          verification_status: ver.legacyVerificationStatus,
          last_checked_at: new Date().toISOString(),
          last_verified_at: new Date().toISOString(),
          last_updated_at: new Date().toISOString(),
          content_hash: pageHash,
          version: (opp.version ?? 1) + 1,
        })
        .eq("id", opp.id);

      updatedCount++;
    } else {
      await admin
        .from("opportunities")
        .update({
          last_checked_at: new Date().toISOString(),
          last_verified_at: new Date().toISOString(),
        })
        .eq("id", opp.id);
    }
  }

  return { checkedCount, updatedCount, withdrawnCount, unavailableCount };
}
