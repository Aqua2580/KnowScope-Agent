import Link from "next/link";
import type { ReactNode } from "react";

import { UserIdentity } from "./user-identity";
import { ConversationHistory } from "./conversation-history";

interface AppShellProps {
  active: "ask" | "admin";
  children: ReactNode;
  currentConversationId?: string;
}

export function AppShell({ active, children, currentConversationId }: AppShellProps) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">知</span>
          <span>
            <strong>KnowScope Agent</strong>
            <small>企业知识智能体</small>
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

        {active === "ask" ? <ConversationHistory currentConversationId={currentConversationId} /> : null}

        <section className="spaces" aria-labelledby="spaces-title">
          <p id="spaces-title">我的知识空间</p>
          <ul>
            <li><span className="space-dot public" />公司公共知识</li>
            <li><span className="space-dot engineering" />研发规范</li>
            <li><span className="space-dot administration" />行政与办公</li>
          </ul>
        </section>

        <UserIdentity />
      </aside>
      <main className="main-surface">{children}</main>
    </div>
  );
}
