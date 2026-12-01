import Link from "next/link";

export function SiteFooter({ showAdminLink = true }: { showAdminLink?: boolean }) {
  return (
    <footer className="site-footer-band">
      <div className="container site-footer">
        <div className="site-footer-brand">
          <span className="site-footer-title">旅行卡片</span>
          <span className="site-footer-note">结构化中文旅行路书与逐日行程</span>
        </div>
        <div className="site-footer-meta">
          {showAdminLink && (
            <Link className="footer-link" href="/admin/guides">
              管理内容
            </Link>
          )}
          <span>资料仅供出行前参考</span>
        </div>
      </div>
    </footer>
  );
}
