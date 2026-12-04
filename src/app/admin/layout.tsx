import "./admin.css";
import { SiteHeader } from "@/components/site-header";

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="admin-shell">
      <div className="site-bar">
        <div className="container">
          <SiteHeader hardNav label="后台导航" />
        </div>
      </div>
      {children}
    </div>
  );
}
