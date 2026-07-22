import Link from "next/link";
import type { ReactNode } from "react";

interface AppShellProps {
  active: "ask" | "admin";
  children: ReactNode;
}

export function AppShell({ active, children }: AppShellProps) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">知</span>
          <span>
            <strong>知域</strong>
            <small>Enterprise Knowledge</small>
          </span>
        </div>

        <nav className="primary-nav" aria-label="主导航">
          <Link className={active === "ask" ? "nav-item active" : "nav-item"} href="/">
            <span aria-hidden="true">✦</span>
            智能问答
          </Link>
          <Link className={active === "admin" ? "nav-item active" : "nav-item"} href="/admin">
            <span aria-hidden="true">▦</span>
            知识管理
          </Link>
        </nav>

        <section className="spaces" aria-labelledby="spaces-title">
          <p id="spaces-title">我的知识空间</p>
          <ul>
            <li><span className="space-dot public" />公司公共知识</li>
            <li><span className="space-dot engineering" />研发规范</li>
            <li><span className="space-dot administration" />行政与办公</li>
          </ul>
        </section>

        <div className="user-card">
          <span className="avatar">林</span>
          <span>
            <strong>林思远</strong>
            <small>研发部 · 普通员工</small>
          </span>
          <span className="status-dot" title="已通过企业身份认证" />
        </div>
      </aside>
      <main className="main-surface">{children}</main>
    </div>
  );
}
