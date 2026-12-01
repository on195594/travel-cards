import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader({ label, children }: { label?: string; children?: React.ReactNode }) {
  return (
    <header className="site-header">
      <Link className="brand" href="/" aria-label="旅行卡片首页">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          <rect x="1.5" y="1.5" width="29" height="29" rx="7" />
          <path d="M5 24 12.5 13l4.5 6 3-4L27 24Z" />
          <circle cx="22" cy="9.5" r="2.6" />
        </svg>
        旅行卡片
      </Link>
      <div className="site-actions">
        {children && <nav className="site-nav" aria-label={label}>{children}</nav>}
        <ThemeToggle />
      </div>
    </header>
  );
}
