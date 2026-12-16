import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type BackgroundJobType =
  | "discovery_sweep"
  | "source_crawl"
  | "ai_extract"
  | "verify_opportunity"
  | "deadline_monitor"
  | "update_monitor"
  | "user_matching";

export interface BackgroundJobRecord {
  id: string;
  job_type: BackgroundJobType;
  idempotency_key: string | null;
  payload: Record<string, unknown>;
  status: "queued" | "running" | "completed" | "failed" | "dead_letter";
  attempts: number;
  max_attempts: number;
  next_run_at: string;
  last_error: string | null;
  result: Record<string, unknown>;
  created_at: string;
}

/**
 * System A6: Idempotent Queue-Based Job Worker with retry & exponential backoff.
 */
export async function enqueueBackgroundJob(params: {
  jobType: BackgroundJobType;
  idempotencyKey?: string;
  payload?: Record<string, unknown>;
  priority?: number;
  maxAttempts?: number;
}): Promise<{ enqueued: boolean; jobId?: string }> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { enqueued: false };

  if (params.idempotencyKey) {
    const { data: existing } = await admin
      .from("background_jobs")
      .select("id, status")
      .eq("idempotency_key", params.idempotencyKey)
      .in("status", ["queued", "running"])
      .maybeSingle();
    if (existing) {
      return { enqueued: false, jobId: existing.id };
    }
  }

  const { data, error } = await admin
    .from("background_jobs")
    .upsert(
      {
        job_type: params.jobType,
        idempotency_key: params.idempotencyKey ?? null,
        payload: params.payload ?? {},
        status: "queued",
        priority: params.priority ?? 50,
        max_attempts: params.maxAttempts ?? 3,
        next_run_at: new Date().toISOString(),
      },
      { onConflict: "idempotency_key", ignoreDuplicates: true }
    )
    .select("id")
    .maybeSingle();

  return { enqueued: !error && Boolean(data?.id), jobId: data?.id };
}

export async function claimDueBackgroundJobs(limit = 5): Promise<BackgroundJobRecord[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];

  const nowIso = new Date().toISOString();
  const { data: candidates } = await admin
    .from("background_jobs")
    .select("*")
    .in("status", ["queued", "failed"])
    .lte("next_run_at", nowIso)
    .order("priority", { ascending: false })
    .order("next_run_at", { ascending: true })
    .limit(limit);

  const claimed: BackgroundJobRecord[] = [];
  for (const job of candidates ?? []) {
    const { data: updated } = await admin
      .from("background_jobs")
      .update({
        status: "running",
        locked_at: nowIso,
        started_at: nowIso,
        attempts: (job.attempts ?? 0) + 1,
      })
      .eq("id", job.id)
      .in("status", ["queued", "failed"])
      .select("*")
      .maybeSingle();

    if (updated) claimed.push(updated as BackgroundJobRecord);
  }

  return claimed;
}

export async function completeBackgroundJob(
  jobId: string,
  result: Record<string, unknown>
) {
  const admin = createAdminSupabaseClient();
  if (!admin) return;
  await admin
    .from("background_jobs")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
      result,
      last_error: null,
    })
    .eq("id", jobId);
}

export async function failBackgroundJob(
  job: BackgroundJobRecord,
  errorMessage: string
) {
  const admin = createAdminSupabaseClient();
  if (!admin) return;
  const attempts = job.attempts;
  const isDead = attempts >= job.max_attempts;
  const backoffMinutes = Math.min(Math.pow(2, attempts) * 5, 1440);
  const nextRunAt = new Date(Date.now() + backoffMinutes * 60 * 1000).toISOString();

  await admin
    .from("background_jobs")
    .update({
      status: isDead ? "dead_letter" : "failed",
      next_run_at: nextRunAt,
      last_error: errorMessage.slice(0, 1000),
    })
    .eq("id", job.id);
}

export async function retryFailedJobs(): Promise<number> {
  const admin = createAdminSupabaseClient();
  if (!admin) return 0;

  const { data } = await admin
    .from("background_jobs")
    .update({
      status: "queued",
      attempts: 0,
      next_run_at: new Date().toISOString(),
      last_error: null,
    })
    .in("status", ["failed", "dead_letter"])
    .select("id");

  return data?.length ?? 0;
}
