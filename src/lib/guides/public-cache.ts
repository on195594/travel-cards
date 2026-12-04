import { unstable_cache } from "next/cache";
import {
  getPublishedGuideBySlug,
  listPublishedDestinations,
  listPublishedGuides,
  listPublishedSitemapEntries,
  PUBLISHED_GUIDES_TAG,
} from "./service";

// Server-side data cache for public pages; every guide write invalidates the tag (see service.ts).
// Search results are not cached, so arbitrary visitor queries cannot grow the cache.
const options = { tags: [PUBLISHED_GUIDES_TAG] };

export const getCachedPublishedGuides = unstable_cache(() => listPublishedGuides(), ["published-guides"], options);
export const getCachedPublishedDestinations = unstable_cache(listPublishedDestinations, ["published-destinations"], options);
export const getCachedSitemapEntries = unstable_cache(listPublishedSitemapEntries, ["published-sitemap"], options);
const getCachedGuideBySlug = unstable_cache(getPublishedGuideBySlug, ["published-guide"], options);

// Unknown slugs are answered from the cached slug list, so probing random URLs neither hits MongoDB nor adds cache entries.
export async function getCachedPublishedGuide(slug: string) {
  const entries = await getCachedSitemapEntries();
  return entries.some((entry) => entry.slug === slug) ? getCachedGuideBySlug(slug) : null;
}
