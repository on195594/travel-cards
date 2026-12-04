import type { Metadata } from "next";
import { GuideSearch } from "@/components/guide-search";
import { SiteFooter } from "@/components/site-footer";
import { getCachedPublishedDestinations, getCachedPublishedGuides } from "@/lib/guides/public-cache";
import { listPublishedGuides } from "@/lib/guides/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

type Props = {
  searchParams?: Promise<{ q?: string | string[] }>;
};

export default async function Home({ searchParams }: Props) {
  const { q } = (await searchParams) ?? {};
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const [guideResult, destinationResult] = await Promise.allSettled([
    query ? listPublishedGuides({ q: query }) : getCachedPublishedGuides(),
    getCachedPublishedDestinations(),
  ]);
  if (guideResult.status === "rejected" && !query) throw guideResult.reason;
  const guides = guideResult.status === "fulfilled" ? guideResult.value : [];
  const destinations = destinationResult.status === "fulfilled" ? destinationResult.value : undefined;
  const searchFailed = guideResult.status === "rejected";
  return (
    <div className="home-layout">
      <GuideSearch key={query} initialGuides={guides} initialQuery={query} initialSearchFailed={searchFailed} destinations={destinations} />
      <SiteFooter />
    </div>
  );
}
