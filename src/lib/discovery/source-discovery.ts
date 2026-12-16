import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  canonicalizeUrl,
  isOfficialIndianGovDomain,
  validateOutboundUrl,
} from "@/lib/security/url-validator";

export interface RegisterCandidateSourceInput {
  url: string;
  title: string;
  snippet?: string;
  discoveredVia: string;
  fromSourceId?: string;
  query?: string;
  stateCode?: string;
  autoPromoteOfficial?: boolean;
}

/**
 * Registers newly discovered official sources dynamically into discovered_sources
 * and auto-promotes validated .gov.in / .nic.in / .ac.in sources to opportunity_sources
 * while recording parent-child source_relationships.
 */
export async function registerDiscoveredSource(
  params: RegisterCandidateSourceInput
): Promise<{ discoveredNew: boolean; promotedSourceId?: string }> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { discoveredNew: false };

  const validation = await validateOutboundUrl(params.url);
  if (!validation.ok) return { discoveredNew: false };

  const canonical = canonicalizeUrl(params.url);
  const domainInfo = isOfficialIndianGovDomain(canonical);
  const confidence = domainInfo.isStrictGov ? 92 : domainInfo.isOfficial ? 78 : 40;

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
