import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 28 28" fill="none" aria-hidden="true" focusable="false">
      <rect className="brand-mark-back" x="5" y="2.5" width="19" height="19" rx="4" />
      <rect className="brand-mark-card" x="2.5" y="6" width="19.5" height="19.5" rx="4.5" />
      <path className="brand-mark-peak" d="M6.2 21.5L10.8 14.5L13.8 18.2L15.8 15.6L18.8 21.5H6.2Z" />
      <circle className="brand-mark-sun" cx="16.4" cy="11.2" r="1.7" />
    </svg>
  );
}

export function SiteHeader({
  label,
  variant = "light",
  hardNav = false,
  children,
}: {
  label?: string;
  variant?: "light" | "dark";
  hardNav?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className={variant === "dark" ? "site-header site-header-dark" : "site-header"}>
      {hardNav ? (
        /* eslint-disable-next-line @next/next/no-html-link-for-pages -- full navigation lets editor beforeunload guard unsaved drafts */
        <a className="brand" href="/" aria-label="旅行卡片首页">
          <BrandMark />
          <span>旅行卡片</span>
        </a>
      ) : (
        <Link className="brand" href="/" aria-label="旅行卡片首页">
          <BrandMark />
          <span>旅行卡片</span>
        </Link>
      )}
      <div className="site-actions">
        {children && <nav className="site-nav" aria-label={label}>{children}</nav>}
        <ThemeToggle variant={variant} />
      </div>
    </header>
  );
}
