import type { MetadataRoute } from "next";
import { EDUCATION_LEVELS, INDIAN_STATES_AND_UTS } from "@/lib/constants/india";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/discover`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${baseUrl}/profile`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${baseUrl}/sources`, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/about`, changeFrequency: "weekly", priority: 0.85 },
    { url: `${baseUrl}/privacy`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${baseUrl}/terms`, changeFrequency: "monthly", priority: 0.4 },
  ];

  const stateRoutes: MetadataRoute.Sitemap = INDIAN_STATES_AND_UTS.map((r) => ({
    url: `${baseUrl}/states/${r.slug}`,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const qualRoutes: MetadataRoute.Sitemap = EDUCATION_LEVELS.map((l) => ({
    url: `${baseUrl}/qualifications/${l.value}`,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  let oppRoutes: MetadataRoute.Sitemap = [];
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabaseClient();
      const { data } = await supabase!
        .from("opportunities")
        .select("slug, last_updated_at")
        .in("verification_status", ["verified", "pending"])
        .order("last_updated_at", { ascending: false })
        .limit(500);

      oppRoutes = (data ?? []).map((o) => ({
        url: `${baseUrl}/opportunities/${o.slug}`,
        lastModified: o.last_updated_at ? new Date(o.last_updated_at) : new Date(),
        changeFrequency: "daily",
        priority: 0.8,
      }));
    } catch {
      // ignore if DB unreachable at build time
    }
  }

  return [...staticRoutes, ...stateRoutes, ...qualRoutes, ...oppRoutes];
}
