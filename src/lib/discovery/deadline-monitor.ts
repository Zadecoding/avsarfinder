import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface DeadlineMonitorResult {
  expiredCount: number;
  closingSoonCount: number;
}

/**
 * System A5: Automated Deadline & Expiry Monitor.
 * Never assumes an opportunity is active merely because its webpage remains online.
 */
export async function runDeadlineMonitor(): Promise<DeadlineMonitorResult> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { expiredCount: 0, closingSoonCount: 0 };

  const nowIso = new Date().toISOString();
  const in7DaysIso = new Date(Date.now() + 7 * 86400 * 1000).toISOString();

  const { data: expiredRows } = await admin
    .from("opportunities")
    .update({
      status: "expired",
      official_verification_status: "EXPIRED",
      last_checked_at: nowIso,
    })
    .lt("application_deadline", nowIso)
    .neq("status", "expired")
    .select("id");

  const { count: closingSoonCount } = await admin
    .from("opportunities")
    .select("id", { count: "exact", head: true })
    .gte("application_deadline", nowIso)
    .lte("application_deadline", in7DaysIso)
    .neq("status", "expired");

  return {
    expiredCount: expiredRows?.length ?? 0,
    closingSoonCount: closingSoonCount ?? 0,
  };
}
