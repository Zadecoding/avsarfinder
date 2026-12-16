import type { MetadataRoute } from "next";
import { EDUCATION_LEVELS, INDIAN_STATES_AND_UTS } from "@/lib/constants/india";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/discover`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${baseUrl}/about`, lastModified: now, changeFrequency: "weekly", priority: 0.85 },
    { url: `${baseUrl}/profile`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${baseUrl}/sources`, lastModified: now, changeFrequency: "daily", priority: 0.7 },
    { url: `${baseUrl}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];

  const stateRoutes: MetadataRoute.Sitemap = INDIAN_STATES_AND_UTS.map((r) => ({
    url: `${baseUrl}/states/${r.slug}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.75,
  }));

  const qualRoutes: MetadataRoute.Sitemap = EDUCATION_LEVELS.map((l) => ({
    url: `${baseUrl}/qualifications/${l.value}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.75,
  }));

  let oppRoutes: MetadataRoute.Sitemap = [];
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabaseClient();
      if (supabase) {
        const { data } = await supabase
          .from("opportunities")
          .select("slug, last_updated_at")
          .in("verification_status", ["verified", "pending"])
          .order("last_updated_at", { ascending: false })
          .limit(500);

        oppRoutes = (data ?? []).map((o) => ({
          url: `${baseUrl}/opportunities/${o.slug}`,
          lastModified: o.last_updated_at ? new Date(o.last_updated_at) : now,
          changeFrequency: "daily",
          priority: 0.8,
        }));
      }
    } catch {
      // ignore if DB unreachable at build time
    }
  }

  return [...staticRoutes, ...stateRoutes, ...qualRoutes, ...oppRoutes];
}
