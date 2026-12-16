import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { retryFailedJobs } from "@/lib/discovery/job-queue";
import { verifyOpportunityRecord } from "@/lib/discovery/verification-engine";
import { runIncrementalMatching } from "@/lib/matching/matching-orchestrator";

const pipelineBodySchema = z.object({
  action: z.enum([
    "run_discovery",
    "run_ai_discovery",
    "run_ingestion",
    "run_monitor_cycle",
    "retry_failed_jobs",
    "recheck_opportunity",
    "run_system_b_matching",
    "verify_opportunity",
  ]),
  sourceId: z.string().uuid().optional(),
  opportunityId: z.string().uuid().optional(),
  verificationStatus: z.enum(["verified", "rejected"]).optional(),
});

async function requireAdmin() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { error: NextResponse.json({ error: "Supabase not configured" }, { status: 503 }) };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  const { data: adminRow } = await supabase
    .from("admin_users")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminRow) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user, role: adminRow.role as string };
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = pipelineBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid pipeline request" }, { status: 400 });
  }
  const body = parsed.data;

  if (
    body.action === "run_ai_discovery" ||
    body.action === "run_discovery" ||
    body.action === "run_ingestion" ||
    body.action === "run_monitor_cycle"
  ) {
    return NextResponse.json({
      status: "disabled",
      message:
        "Background crawling has been disabled to save tokens and database storage. Results are fetched live on-demand when users search or update their profile.",
    });
  }

  if (body.action === "retry_failed_jobs") {
    const requeued = await retryFailedJobs();
    return NextResponse.json({
      message: `Re-queued ${requeued} failed/dead-letter job(s) for retry.`,
      requeued,
    });
  }

  if (body.action === "recheck_opportunity" && body.opportunityId) {
    const admin = createAdminSupabaseClient();
    if (!admin) return NextResponse.json({ error: "Service role missing" }, { status: 503 });

    const { data: opp } = await admin
      .from("opportunities")
      .select("*")
      .eq("id", body.opportunityId)
      .maybeSingle();

    if (!opp) return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });

    const ver = await verifyOpportunityRecord({
      opportunityId: opp.id,
      previousStatus: opp.official_verification_status,
      sourceUrl: opp.source_url,
      officialNotificationUrl: opp.official_notification_url,
      officialApplicationUrl: opp.official_application_url,
      applicationDeadline: opp.application_deadline,
      title: opp.title,
      summary: opp.summary,
      probeRemote: true,
    });

    await admin
      .from("opportunities")
      .update({
        official_verification_status: ver.status,
        verification_status: ver.legacyVerificationStatus,
        verification_evidence: ver.evidenceUrls,
        last_verified_at: new Date().toISOString(),
        last_checked_at: new Date().toISOString(),
        status: ver.isExpired || ver.isWithdrawn ? "expired" : opp.status,
      })
      .eq("id", opp.id);

    return NextResponse.json({
      message: `Rechecked "${opp.title}": ${ver.status} (${ver.notes})`,
      verification: ver,
    });
  }

  if (body.action === "run_system_b_matching") {
    const res = await runIncrementalMatching({
      triggerType: "manual_admin",
    });
    return NextResponse.json({
      message: `System B matching processed ${res.usersProcessed} user(s) and updated ${res.matchesUpdated} match record(s).`,
      matching: res,
    });
  }

  if (body.action === "verify_opportunity" && body.opportunityId && body.verificationStatus) {
    const admin = createAdminSupabaseClient();
    if (!admin) return NextResponse.json({ error: "Service role missing" }, { status: 503 });

    const { error } = await admin
      .from("opportunities")
      .update({
        verification_status: body.verificationStatus,
        official_verification_status:
          body.verificationStatus === "verified" ? "VERIFIED_OFFICIAL" : "NEEDS_REVIEW",
        status: body.verificationStatus === "verified" ? "verified" : "pending_verification",
        last_verified_at: new Date().toISOString(),
        last_updated_at: new Date().toISOString(),
      })
      .eq("id", body.opportunityId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
