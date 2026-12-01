import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <div className="masthead">
        <div className="container">
          <SiteHeader />
        </div>
      </div>
      <main id="main-content" className="container not-found" tabIndex={-1}>
        <h1 className="display-title">页面不存在</h1>
        <p>链接可能有误，或攻略尚未发布。返回首页看看其他旅行攻略。</p>
        <Link className="button" href="/">返回旅行卡片</Link>
      </main>
    </>
  );
}
