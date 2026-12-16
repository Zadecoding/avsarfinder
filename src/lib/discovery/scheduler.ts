import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface ScheduleSnapshot {
  lastSuccessfulDiscoveryAt: string | null;
  nextScheduledDiscoveryAt: string;
  intervalHours: number;
}

/**
 * System A6: Configurable Discovery Scheduler Metadata.
 * Aligns with vercel.json cron intervals (every 4 hours for discovery, 30 mins for monitoring).
 */
export async function getSystemAScheduleSnapshot(): Promise<ScheduleSnapshot> {
  const intervalHours = Number(process.env.DISCOVERY_INTERVAL_HOURS || 4);
  const admin = createAdminSupabaseClient();

  if (!admin) {
    return {
      lastSuccessfulDiscoveryAt: null,
      nextScheduledDiscoveryAt: new Date(Date.now() + intervalHours * 3600 * 1000).toISOString(),
      intervalHours,
    };
  }

  const { data: lastRun } = await admin
    .from("ingestion_runs")
    .select("completed_at")
    .in("status", ["completed", "partial"])
    .in("run_type", ["system_a_ai_discovery", "source_discovery"])
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const lastAt = (lastRun?.completed_at as string | null) ?? null;
  const baseMs = lastAt ? new Date(lastAt).getTime() : Date.now();
  const nextAt = new Date(baseMs + intervalHours * 3600 * 1000).toISOString();

  return {
    lastSuccessfulDiscoveryAt: lastAt,
    nextScheduledDiscoveryAt: nextAt,
    intervalHours,
  };
}
