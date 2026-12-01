import type { Metadata } from "next";
import { GuideSearch } from "@/components/guide-search";
import { listPublishedDestinations, listPublishedGuides } from "@/lib/guides";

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
    listPublishedGuides({ q: query }),
    query ? listPublishedDestinations() : undefined,
  ]);
  if (guideResult.status === "rejected" && !query) throw guideResult.reason;
  const guides = guideResult.status === "fulfilled" ? guideResult.value : [];
  const destinations = destinationResult.status === "fulfilled" ? destinationResult.value : undefined;
  const searchFailed = guideResult.status === "rejected" || destinationResult.status === "rejected";
  return (
    <div className="home-layout">
      <GuideSearch key={query} initialGuides={guides} initialQuery={query} initialSearchFailed={searchFailed} destinations={destinations} />

      <footer className="site-footer container">
        <span>旅行卡片 · 让攻略更清晰</span>
        <span>资料仅供出行前参考</span>
      </footer>
    </div>
  );
}
