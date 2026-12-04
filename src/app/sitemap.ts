import type { MetadataRoute } from "next";
import { getSiteOrigin } from "@/lib/env";
import { getCachedSitemapEntries } from "@/lib/guides/public-cache";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const guideEntries: MetadataRoute.Sitemap = (await getCachedSitemapEntries()).map((guide) => ({
    url: `${origin}/guides/${guide.slug}`,
    lastModified: new Date(guide.updatedAt),
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  return [
    {
      url: origin,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 1.0,
    },
    ...guideEntries,
  ];
}
