import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  canonicalizeUrl,
  isOfficialIndianGovDomain,
  validateOutboundUrl,
} from "@/lib/security/url-validator";

const createSourceSchema = z.object({
  name: z.string().min(2).max(200),
  baseUrl: z.string().url(),
  feedUrl: z.string().url().optional().nullable().or(z.literal("")),
  sitemapUrl: z.string().url().optional().nullable().or(z.literal("")),
  authorityType: z.string().min(2).max(60).default("government_portal"),
  stateCode: z.string().max(12).optional().nullable(),
  adapterType: z
    .enum([
      "rss",
      "atom",
      "sitemap",
      "html",
      "pdf_index",
      "api_setu",
      "ogd_india",
      "json_api",
      "search_discovery",
    ])
    .default("html"),
  crawlFrequencyMinutes: z.coerce.number().int().min(15).max(10080).default(360),
  priorityScore: z.coerce.number().int().min(1).max(100).default(70),
});

const patchSourceSchema = z.object({
  action: z.enum(["toggle_source", "promote_discovered", "reject_discovered", "update_priority"]),
  id: z.string().uuid(),
  isActive: z.boolean().optional(),
  priorityScore: z.coerce.number().int().min(1).max(100).optional(),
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

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const admin = createAdminSupabaseClient();
  if (!admin) return NextResponse.json({ error: "Service role missing" }, { status: 503 });

  const [sources, discovered] = await Promise.all([
    admin.from("opportunity_sources").select("*").order("priority_score", { ascending: false }).limit(200),
    admin.from("discovered_sources").select("*").order("created_at", { ascending: false }).limit(100),
  ]);

  return NextResponse.json({
    sources: sources.data ?? [],
    discoveredSources: discovered.data ?? [],
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const admin = createAdminSupabaseClient();
  if (!admin) return NextResponse.json({ error: "Service role missing" }, { status: 503 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = createSourceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const v = parsed.data;
  const ssrfCheck = await validateOutboundUrl(v.baseUrl);
  if (!ssrfCheck.ok) {
    return NextResponse.json({ error: `Unsafe URL rejected: ${ssrfCheck.reason}` }, { status: 400 });
  }
  if (v.feedUrl) {
    const feedCheck = await validateOutboundUrl(v.feedUrl);
    if (!feedCheck.ok) {
      return NextResponse.json({ error: `Unsafe feedUrl rejected: ${feedCheck.reason}` }, { status: 400 });
    }
  }
  if (v.sitemapUrl) {
    const sitemapCheck = await validateOutboundUrl(v.sitemapUrl);
    if (!sitemapCheck.ok) {
      return NextResponse.json({ error: `Unsafe sitemapUrl rejected: ${sitemapCheck.reason}` }, { status: 400 });
    }
  }

  const canonical = canonicalizeUrl(v.baseUrl);
  const domainInfo = isOfficialIndianGovDomain(canonical);

  const { data, error } = await admin
    .from("opportunity_sources")
    .upsert(
      {
        name: v.name,
        base_url: canonical,
        normalized_domain: domainInfo.domain,
        feed_url: v.feedUrl || null,
        sitemap_url: v.sitemapUrl || null,
        authority_type: v.authorityType,
        state_code: v.stateCode || null,
        adapter_type: v.adapterType,
        discovery_method: "manual",
        verification_status: domainInfo.isOfficial ? "verified" : "pending",
        is_official_gov_domain: domainInfo.isOfficial,
        is_active: true,
        crawl_frequency_minutes: v.crawlFrequencyMinutes,
        priority_score: v.priorityScore,
      },
      { onConflict: "base_url" }
    )
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ source: data });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const admin = createAdminSupabaseClient();
  if (!admin) return NextResponse.json({ error: "Service role missing" }, { status: 503 });

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsedPatch = patchSourceSchema.safeParse(rawBody);
  if (!parsedPatch.success) {
    return NextResponse.json({ error: "Invalid source action payload" }, { status: 400 });
  }
  const body = parsedPatch.data;

  if (body.action === "toggle_source") {
    const { error } = await admin
      .from("opportunity_sources")
      .update({ is_active: Boolean(body.isActive) })
      .eq("id", body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "update_priority" && typeof body.priorityScore === "number") {
    const { error } = await admin
      .from("opportunity_sources")
      .update({ priority_score: Math.min(100, Math.max(1, body.priorityScore)) })
      .eq("id", body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "reject_discovered") {
    await admin
      .from("discovered_sources")
      .update({
        status: "rejected",
        reviewed_by: auth.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", body.id);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "promote_discovered") {
    const { data: disc } = await admin
      .from("discovered_sources")
      .select("*")
      .eq("id", body.id)
      .single();
    if (!disc) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const candidateCheck = await validateOutboundUrl(disc.candidate_url);
    if (!candidateCheck.ok) {
      return NextResponse.json(
        { error: `Unsafe candidate URL rejected: ${candidateCheck.reason}` },
        { status: 400 }
      );
    }

    const { data: promoted, error } = await admin
      .from("opportunity_sources")
      .upsert(
        {
          name: disc.title || disc.normalized_domain,
          base_url: disc.candidate_url,
          normalized_domain: disc.normalized_domain,
          state_code: disc.inferred_state_code,
          adapter_type: disc.inferred_adapter_type || "html",
          discovery_method: disc.discovered_via,
          verification_status: "verified",
          is_official_gov_domain: disc.is_official_gov_domain,
          is_active: true,
        },
        { onConflict: "base_url" }
      )
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await admin
      .from("discovered_sources")
      .update({
        status: "promoted",
        promoted_source_id: promoted.id,
        reviewed_by: auth.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", body.id);

    return NextResponse.json({ source: promoted });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
