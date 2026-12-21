import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AtlasGridArt } from "@/components/atlas-grid-art";
import { CopyLink } from "@/components/copy-link";
import { ItineraryReader } from "@/components/itinerary-reader";
import { MarkdownContent } from "@/components/markdown-content";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getSiteOrigin } from "@/lib/env";
import { formatFileSize } from "@/lib/format";
import { imageSrcSet } from "@/lib/storage/image-srcset";
import { getCachedPublishedGuide } from "@/lib/guides/public-cache";
import { getDayDisplayTitle, getSectionId, sectionKindLabels } from "@/lib/guides/navigation";
import "./guide.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };
const getGuide = cache(getCachedPublishedGuide);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = await getGuide((await params).slug);
  if (!guide) return { title: "攻略不存在" };
  const images = guide.coverImage ? [{ url: guide.coverImage.publicUrl, alt: guide.coverImage.alt }] : [];
  const canonicalPath = `/guides/${guide.slug}`;
  return {
    title: guide.title,
    description: guide.excerpt,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: guide.title,
      description: guide.excerpt,
      url: canonicalPath,
      type: "article",
      publishedTime: guide.publishedAt,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: guide.title,
      description: guide.excerpt,
      images: guide.coverImage ? [guide.coverImage.publicUrl] : [],
    },
  };
}

export default async function GuidePage({ params }: Props) {
  const guide = await getGuide((await params).slug);
  if (!guide) notFound();
  const totalStops = guide.itinerary.reduce((sum, day) => sum + day.items.length, 0);
  const hasAttachments = Boolean(guide.attachments && guide.attachments.length > 0);
  const totalNavTargets = guide.itinerary.length + guide.sections.length + (guide.sources.length > 0 ? 1 : 0) + (hasAttachments ? 1 : 0);

  const origin = getSiteOrigin();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.excerpt,
    image: guide.coverImage ? [guide.coverImage.publicUrl] : undefined,
    datePublished: guide.publishedAt,
    dateModified: guide.updatedAt,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${origin}/guides/${guide.slug}`,
    },
    about: {
      "@type": "TouristDestination",
      name: guide.destination,
    },
  };

  const metaParts = [
    guide.destination,
    `${guide.days} 天`,
    totalStops > 0 ? `${totalStops} 个行程地点` : null,
    hasAttachments ? `${guide.attachments.length} 份出行文件` : null,
    guide.sources.length > 0 ? `${guide.sources.length} 条参考来源` : null,
  ].filter(Boolean);

  return (
    <div className="page-shell">
      <div className="detail-banner">
        <div className="container">
          <SiteHeader variant="dark" label="详情页导航">
            <Link className="nav-link" href="/">全部攻略</Link>
          </SiteHeader>
        </div>
      </div>

      <main className="page-main">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
        <header className={guide.coverImage ? "detail-hero has-cover" : "detail-hero"}>
          <AtlasGridArt className="atlas-art atlas-art-dark" />
          <div id="main-content" className="container detail-heading" tabIndex={-1}>
            <h1 className="display-title">{guide.title}</h1>
            <p className="detail-meta">{metaParts.join(" · ")}</p>
            <p className="hero-lede">{guide.excerpt}</p>
            <CopyLink primary />
          </div>
        </header>

        {guide.coverImage && (
          <figure className="container cover-stage">
            <div className="cover-frame">
              {/* Admin-configured R2/custom domains cannot be enumerated at build time. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="cover"
                src={guide.coverImage.publicUrl}
                srcSet={imageSrcSet(guide.coverImage)}
                sizes="(max-width: 1232px) calc(100vw - 2rem), 1176px"
                alt={guide.coverImage.alt}
                fetchPriority="high"
                decoding="async"
              />
            </div>
            <figcaption>
              <a className="cover-original" href={guide.coverImage.publicUrl} target="_blank" rel="noopener noreferrer">
                查看封面原图（新窗口） <span aria-hidden="true">↗</span>
              </a>
            </figcaption>
          </figure>
        )}

        {totalNavTargets > 1 && (
          <nav className="toc" aria-label="攻略快速跳转">
            <div className="container toc-inner">
              {guide.itinerary.map((day) => {
                const subTitle = getDayDisplayTitle(day.title, day.day);
                return (
                  <a className="toc-link" key={day.day} href={`#day-${day.day}`} title={`第 ${day.day} 天${subTitle ? `：${subTitle}` : ""}`}>
                    第 {day.day} 天
                  </a>
                );
              })}
              {guide.sections.map((section, index) => {
                const sectionId = getSectionId(section.kind, index, guide.sections);
                const kindLabel = sectionKindLabels[section.kind] ?? "实用建议";
                const isKindUnique = guide.sections.filter((s) => s.kind === section.kind).length === 1;
                const label = isKindUnique ? kindLabel : (section.title || kindLabel);
                return (
                  <a className="toc-link" key={sectionId} href={`#${sectionId}`} title={`${kindLabel}：${section.title}`}>
                    {label}
                  </a>
                );
              })}
              {hasAttachments && <a className="toc-link" href="#attachments" title="路线文件与资料下载">路线与资料</a>}
              {guide.sources.length > 0 && <a className="toc-link" href="#sources" title="出行参考资料">参考资料</a>}
            </div>
          </nav>
        )}

        <article className="container article">
          <section className="itinerary-section" id="itinerary" aria-labelledby="itinerary-title">
            <h2 className="article-title" id="itinerary-title">逐日行程</h2>
            {guide.itinerary.length > 1 && (
              <details className="route-index">
                <summary>行程速览</summary>
                {guide.itinerary.map(day => (
                  <a className="guide-row route-link" key={day.day} href={`#day-${day.day}`}>
                    <span className="row-aside">第 {day.day} 天</span>
                    <span className="row-main">
                      <strong>{getDayDisplayTitle(day.title, day.day) || day.title}</strong>
                      {day.items.length > 0 && <span>{day.items.map(item => item.place).join(" · ")}</span>}
                    </span>
                  </a>
                ))}
              </details>
            )}
            <ItineraryReader days={guide.itinerary.map(day => ({
              day: day.day,
              content: (
                <>
                  <div className="row-aside">
                    <span className="day-number">第 {day.day} 天</span>
                    {day.items.length > 0 && <span className="row-aside-meta">{day.items.length} 个地点</span>}
                  </div>
                  <div className="row-main">
                    <h3 className="day-title">{getDayDisplayTitle(day.title, day.day) || day.title}</h3>
                    {day.dayIntro && <p className="day-intro">{day.dayIntro}</p>}
                    <ol className="timeline-list">
                      {day.items.map((item, index) => (
                        <li className="timeline-item" key={`${item.place}-${index}`}>
                          <p className="timeline-header">
                            {item.time && <span className="time-label">{item.time}</span>}
                            <strong className="place-name">{item.place}</strong>
                          </p>
                          <p className="item-desc">{item.description}</p>
                          {item.tips?.trim() && <p className="timeline-note">提醒：{item.tips}</p>}
                        </li>
                      ))}
                    </ol>
                  </div>
                </>
              ),
            }))} />
          </section>

          {guide.sections.map((section, index) => {
            const sectionId = getSectionId(section.kind, index, guide.sections);
            return (
              <section className="guide-row section-block" id={sectionId} key={`${section.kind}-${index}`}>
                <div className="row-aside"><span className="row-aside-label">{sectionKindLabels[section.kind] ?? "实用建议"}</span></div>
                <div className="row-main">
                  <h2>{section.title}</h2>
                  <MarkdownContent content={section.body} />
                </div>
              </section>
            );
          })}

          {hasAttachments && (
            <section className="guide-row section-block" id="attachments">
              <div className="row-aside"><span className="row-aside-label">出行资料</span></div>
              <div className="row-main">
                <h2>路线文件与资料下载</h2>
                <ul className="file-list">
                  {guide.attachments.map((attachment) => (
                    <li className="file-row" key={attachment.id}>
                      <span className="file-format">{attachment.type.toUpperCase()}</span>
                      <div className="file-info">
                        <strong className="file-name">{attachment.name}</strong>
                        <span className="file-size">{formatFileSize(attachment.size)}</span>
                        {attachment.description && <p className="file-desc">{attachment.description}</p>}
                      </div>
                      <a
                        className="button secondary file-download"
                        href={attachment.publicUrl}
                        download={attachment.name}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        下载文件 <span aria-hidden="true">↓</span>
                      </a>
                    </li>
                  ))}
                </ul>
                <p className="tip">
                  路线文件使用提示：下载 GPX/KML 路线文件后，可在手机“文件”或“下载管理”中选择“用两步路 / 奥维互动地图 / 高德地图打开”加载离线轨迹。若在微信等应用内置浏览器中无法直接下载，请点击右上角菜单选择“在浏览器中打开”。
                </p>
              </div>
            </section>
          )}

          {guide.sources.length > 0 && (
            <section className="guide-row section-block" id="sources">
              <div className="row-aside"><span className="row-aside-label">参考来源</span></div>
              <div className="row-main">
                <h2>出行参考资料（{guide.sources.length}）</h2>
                <ul className="sources-list">
                  {guide.sources.slice(0, 3).map((source, index) => (
                    <SourceItem source={source} key={`${source.url}-${index}`} />
                  ))}
                </ul>
                {guide.sources.length > 3 && (
                  <details className="sources-more-details">
                    <summary className="sources-more-summary">
                      <span>查看其余 {guide.sources.length - 3} 项出行参考来源</span>
                      <span className="accordion-chevron" aria-hidden="true">▾</span>
                    </summary>
                    <ul className="sources-list">
                      {guide.sources.slice(3).map((source, index) => (
                        <SourceItem source={source} key={`${source.url}-${index + 3}`} />
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </section>
          )}

          <div className="guide-row article-end">
            <div className="row-aside" />
            <div className="row-main">
              <p className="warning">旅行政策、开放时间和价格可能变化，请在出发前通过官方渠道复核。</p>
              <div className="detail-footer-actions">
                <Link className="text-link" href="/">← 返回全部攻略</Link>
                <a className="text-link" href="#itinerary">回到行程顶部 ↑</a>
                <CopyLink />
              </div>
            </div>
          </div>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}

type GuideSource = NonNullable<Awaited<ReturnType<typeof getCachedPublishedGuide>>>["sources"][number];

function SourceItem({ source }: { source: GuideSource }) {
  return (
    <li className="source-item">
      <a className="source-title" href={source.url} target="_blank" rel="noreferrer">
        {source.title} <span aria-hidden="true">↗</span>
      </a>
      <span className="source-meta">访问于 {new Date(source.accessedAt).toLocaleDateString("zh-CN")}</span>
      {source.citedText && <blockquote className="source-quote">{source.citedText}</blockquote>}
    </li>
  );
}
