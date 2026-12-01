import Link from "next/link";
import type { GuideSummary } from "@/lib/guides/schema";
import { imageSrcSet } from "@/lib/storage/image-srcset";

const CARD_SIZES = "(max-width: 600px) calc(100vw - 2rem), (max-width: 1020px) calc((100vw - 3.5rem) / 2), (max-width: 1232px) calc((100vw - 6rem) / 3), 378px";
const FEATURED_SIZES = "(max-width: 960px) calc(100vw - 2rem), (max-width: 1232px) calc((100vw - 2rem) * 0.58), 696px";

export function GuideCard({ guide, priority = false, featured = false }: { guide: GuideSummary; priority?: boolean; featured?: boolean }) {
  const href = `/guides/${guide.slug}`;
  return (
    <article className={featured ? "card card-featured" : "card"}>
      <Link className="card-link" href={href} aria-labelledby={`guide-title-${guide.id}`}>
        {guide.coverImage ? (
          <div className="card-media">
            {/* Admin-configured R2/custom domains cannot be enumerated at build time. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="card-image"
              src={guide.coverImage.publicUrl}
              srcSet={imageSrcSet(guide.coverImage)}
              sizes={featured ? FEATURED_SIZES : CARD_SIZES}
              alt={guide.coverImage.alt}
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : undefined}
              decoding="async"
            />
          </div>
        ) : (
          <div className="card-media card-media-empty" aria-hidden="true">
            <span className="card-media-destination">{guide.destination}</span>
          </div>
        )}
        <div className="card-body">
          <p className="card-meta">
            <span className="card-days">{guide.days} 天</span>
            {guide.hasRouteTrack && <span className="card-track">含离线轨迹</span>}
            <span className="card-destination">{guide.destination}</span>
          </p>
          <h3 id={`guide-title-${guide.id}`}>{guide.title}</h3>
          <p className="card-excerpt">{guide.excerpt}</p>
          {featured && (
            <span className="card-cta" aria-hidden="true">
              阅读完整路书 <span className="card-cta-arrow">→</span>
            </span>
          )}
        </div>
      </Link>
    </article>
  );
}
