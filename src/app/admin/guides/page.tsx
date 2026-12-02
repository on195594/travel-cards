/* eslint-disable @next/next/no-html-link-for-pages -- full navigation lets editor beforeunload guard browser back */
import Link from "next/link";
import { requireAdminPage, signOut } from "@/auth";
import { listAdminGuides } from "@/lib/guides/service";

export const dynamic = "force-dynamic";

export default async function AdminGuidesPage() {
  await requireAdminPage();
  const guides = await listAdminGuides();
  return (
    <main id="main-content" className="container admin">
      <header className="admin-header">
        <div>
          <Link className="back-link" href="/">← 返回旅行卡片</Link>
          <h1>旅行攻略</h1>
        </div>
        <div className="actions">
          {process.env.MCP_OAUTH_ENABLED === "true" && (
            <Link className="button secondary" href="/admin/oauth">外部应用授权</Link>
          )}
          <a className="button" href="/admin/guides/new">新建攻略</a>
          <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
            <button className="secondary" type="submit">退出</button>
          </form>
        </div>
      </header>
      {guides.length ? (
        <div className="admin-list">
          {guides.map((guide) => (
            <article key={guide.id}>
              <div>
                <span className={`status ${guide.status}`}>{guide.status === "published" ? "已发布" : "草稿"}</span>
                <h2><a href={`/admin/guides/${guide.id}`}>{guide.title || "未命名攻略"}</a></h2>
                <p>{guide.destination || "未填写目的地"} · {guide.days} 天</p>
              </div>
              <a className="button secondary" href={`/admin/guides/${guide.id}`} aria-label={`编辑攻略：${guide.title || "未命名攻略"}`}>编辑</a>
            </article>
          ))}
        </div>
      ) : (
        <p className="empty">还没有攻略，先新建一篇。</p>
      )}
    </main>
  );
}
