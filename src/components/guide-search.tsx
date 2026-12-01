"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GuideSummary } from "@/lib/guides/schema";
import { guideSummarySchema } from "@/lib/guides/schema";
import Link from "next/link";
import { AtlasGridArt } from "@/components/atlas-grid-art";
import { GuideCard } from "@/components/guide-card";
import { SiteHeader } from "@/components/site-header";

type Props = {
  initialGuides: GuideSummary[];
  initialQuery?: string;
  initialSearchFailed?: boolean;
  destinations?: string[];
};

function filterGuides(guides: GuideSummary[], query: string): GuideSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return guides;
  return guides.filter((guide) => guide.title.toLowerCase().includes(q) || guide.destination.toLowerCase().includes(q) || guide.excerpt.toLowerCase().includes(q));
}

function syncUrl(q: string) {
  if (typeof window !== "undefined") {
    const url = new URL(window.location.href);
    const currentQ = url.searchParams.get("q") || "";
    const nextQ = q.trim();
    if (currentQ !== nextQ) {
      if (nextQ) url.searchParams.set("q", nextQ);
      else url.searchParams.delete("q");
      window.history.replaceState(null, "", url.toString());
    }
  }
}

export function GuideSearch({ initialGuides, initialQuery = "", initialSearchFailed = false, destinations: initialDestinations }: Props) {
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [remoteSearch, setRemoteSearch] = useState<{ query: string; status: "success" | "error"; guides: GuideSummary[] } | undefined>({ query: initialQuery.trim(), status: initialSearchFailed ? "error" : "success", guides: initialGuides });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const q = query.trim();
    if (remoteSearch?.query === q) return;
    if (!q && !initialQuery.trim()) {
      syncUrl("");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      syncUrl(q);
      fetch(`/api/guides?q=${encodeURIComponent(q)}`, { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) })
        .then((response) => {
          if (!response.ok) throw new Error("search failed");
          return response.json() as Promise<{ guides?: unknown }>;
        })
        .then((data) => {
          const guides = guideSummarySchema.array().parse(data.guides);
          if (!controller.signal.aborted) setRemoteSearch({ query: q, status: "success", guides });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setRemoteSearch({ query: q, status: "error", guides: filterGuides(initialGuides, q) });
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, initialGuides, initialQuery, query, remoteSearch]);

  const destinations = useMemo(() => {
    if (initialDestinations) return initialDestinations;
    const list: string[] = [];
    const seen = new Set<string>();
    const guides = initialQuery.trim() && remoteSearch?.query === "" && remoteSearch.status === "success" ? remoteSearch.guides : initialGuides;
    for (const guide of guides) {
      const dest = guide.destination?.trim();
      if (dest && !seen.has(dest)) {
        seen.add(dest);
        list.push(dest);
      }
    }
    return list;
  }, [initialDestinations, initialGuides, initialQuery, remoteSearch]);

  const filtered = useMemo(() => remoteSearch?.query === query.trim() ? remoteSearch.guides : filterGuides(initialGuides, query), [initialGuides, query, remoteSearch]);
  const searchStatus = remoteSearch?.query === query.trim() ? remoteSearch.status : !query.trim() && !initialQuery.trim() ? "idle" : "pending";

  function changeQuery(value: string) {
    if (value === query) return;
    if (value.trim() !== query.trim()) setRemoteSearch(undefined);
    setQuery(value);
  }

  function handleClear() {
    changeQuery("");
    syncUrl("");
    searchInput.current?.focus();
  }

  function handleChipSelect(dest: string) {
    const next = query.trim().toLowerCase() === dest.toLowerCase() ? "" : dest;
    changeQuery(next);
    syncUrl(next);
  }

  const searching = Boolean(query.trim());

  return (
    <>
      <div className="site-bar">
        <div className="container">
          <SiteHeader label="快捷导航">
            <Link className="nav-link" href="/admin/guides">管理内容</Link>
          </SiteHeader>
        </div>
      </div>

      <main id="main-content" className="home-main" tabIndex={-1}>
        <section className="home-masthead" id="guides" aria-labelledby="home-hero-title">
          <AtlasGridArt className="atlas-art atlas-art-light" />
          <div className="container masthead-inner">
            <div className="masthead-top">
              <div>
                <h1 id="home-hero-title" className="display-title">逐日旅行路书</h1>
                <p className="masthead-lede">按目的地查找已核对的中文行程、离线轨迹与出行建议，覆盖 {destinations.length} 个目的地。</p>
              </div>

              <div className="search-box" role="search" aria-label="攻略搜索">
                <svg className="search-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                </svg>
                <input
                  ref={searchInput}
                  className="search-input"
                  type="search"
                  value={query}
                  onChange={(e) => changeQuery(e.target.value)}
                  placeholder="搜索目的地或关键词"
                  aria-label="搜索攻略"
                  aria-controls="guide-results"
                  maxLength={200}
                />
                {query && (
                  <button
                    className="search-clear-btn"
                    type="button"
                    onClick={handleClear}
                    aria-label="清除搜索关键词"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {destinations.length > 0 && (
              <div className="destination-rail-band">
                <div className="destination-tabs" role="group" aria-label="目的地快捷搜索">
                  <button
                    type="button"
                    className="destination-tab"
                    onClick={() => handleChipSelect("")}
                    aria-pressed={!searching}
                  >
                    全部路线
                  </button>
                  {destinations.map((dest) => {
                    const isActive = query.trim().toLowerCase() === dest.toLowerCase();
                    return (
                      <button
                        key={dest}
                        type="button"
                        className="destination-tab"
                        onClick={() => handleChipSelect(dest)}
                        aria-pressed={isActive}
                        title={dest}
                      >
                        {dest}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="container guide-feed" id="guide-results" aria-labelledby="guide-list-title">
          <div className="feed-head">
            <h2 id="guide-list-title">{searching ? "搜索结果" : "全部旅行攻略"}</h2>
            <span className="section-count" role="status" aria-atomic="true">
              {searchStatus === "pending" ? "正在搜索…"
                : searchStatus === "error" ? "搜索暂时不可用"
                : searchStatus === "success" && searching ? `找到 ${filtered.length} 篇攻略`
                : `共 ${filtered.length} 篇攻略`}
            </span>
          </div>

          {searchStatus === "error" && (
            <div className="empty">
              <p className="error" role="alert">未能完成搜索，请重试。</p>
              <p className="hint">{filtered.length ? `下方仅展示已加载攻略中的 ${filtered.length} 项匹配，可能不完整。` : "已加载的攻略中没有匹配项，其他结果暂时无法查询。"}</p>
              <button type="button" onClick={() => { setRemoteSearch(undefined); setAttempt((value) => value + 1); }}>重新搜索</button>
            </div>
          )}
          {searchStatus === "pending" && filtered.length > 0 && <p className="hint">正在查询，下方暂为已加载攻略中的匹配。</p>}

          {filtered.length ? (
            <div className={filtered.length >= 3 ? "grid grid-featured" : "grid"}>
              {filtered.map((guide, index) => (
                <GuideCard key={guide.id} guide={guide} priority={index === 0} featured={index === 0 && filtered.length >= 3} />
              ))}
            </div>
          ) : searchStatus === "error" || searchStatus === "pending" ? null : !searching ? (
            <div className="empty"><h3>旅程正在准备中</h3><p>暂时没有已发布攻略，稍后再来发现新的目的地。</p></div>
          ) : (
            <div className="empty">
              <p>未找到与“<strong>{query}</strong>”相关的旅行攻略。</p>
              <p className="hint">试试城市名称，或换一个简短的关键词。</p>
              <button type="button" onClick={handleClear}>
                清除搜索关键词
              </button>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
