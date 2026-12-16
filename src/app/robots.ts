import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/discover",
          "/profile",
          "/sources",
          "/opportunities/",
          "/states/",
          "/qualifications/",
          "/about",
          "/privacy",
          "/terms",
        ],
        disallow: ["/admin", "/api/", "/dashboard", "/auth/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
