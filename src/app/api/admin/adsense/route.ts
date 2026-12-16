import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const adsenseSchema = z.object({
  enabled: z.boolean(),
  publisherId: z.string().max(64).regex(/^(|ca-pub-\d{10,20})$/, "Must be empty or ca-pub-..."),
  placements: z.object({
    homepage_banner: z.object({ enabled: z.boolean(), slotId: z.string().max(40) }),
    search_results_sidebar: z.object({ enabled: z.boolean(), slotId: z.string().max(40) }),
    opportunity_detail_footer: z.object({ enabled: z.boolean(), slotId: z.string().max(40) }),
    info_page_inline: z.object({ enabled: z.boolean(), slotId: z.string().max(40) }),
  }),
});

export async function PUT(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: adminRow } = await supabase
    .from("admin_users")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminRow || adminRow.role !== "super_admin") {
    return NextResponse.json({ error: "Super admin required" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = adsenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid AdSense configuration", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();
  if (!admin) return NextResponse.json({ error: "Service role missing" }, { status: 503 });

  const { error } = await admin.from("system_configs").upsert(
    {
      key: "adsense_config",
      value: parsed.data,
      is_public: true,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ config: parsed.data });
}
