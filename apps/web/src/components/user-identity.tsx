"use client";

import { useEffect, useState } from "react";

interface SessionUser {
  displayName: string;
  email: string | null;
  roles: string[];
}

type SessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; user: SessionUser };

const roleLabels: Record<string, string> = {
  auditor: "审计员",
  department_admin: "部门管理员",
  employee: "普通员工",
  knowledge_admin: "知识管理员",
  system_admin: "系统管理员",
};

function primaryRole(roles: string[]): string {
  const priority = ["system_admin", "knowledge_admin", "department_admin", "auditor", "employee"];
  const role = priority.find((candidate) => roles.includes(candidate));
  return role ? (roleLabels[role] ?? "企业用户") : "企业用户";
}

export function UserIdentity() {
  const [session, setSession] = useState<SessionState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as { authenticated: true; user: SessionUser };
      })
      .then((result) => {
        if (cancelled) return;
        setSession(result ? { status: "authenticated", user: result.user } : { status: "anonymous" });
      })
      .catch(() => {
        if (!cancelled) setSession({ status: "anonymous" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function logout(): Promise<void> {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    const body = (await response.json()) as { logoutUrl: string };
    window.location.assign(body.logoutUrl);
  }

  if (session.status === "loading") {
    return <div className="user-card user-card-loading" aria-label="正在确认登录状态" />;
  }

  if (session.status === "anonymous") {
    return (
      <a className="login-card" href="/api/auth/login">
        <span className="avatar">→</span>
        <span>
          <strong>登录企业账号</strong>
          <small>Keycloak · PKCE</small>
        </span>
      </a>
    );
  }

  const { user } = session;
  return (
    <div className="user-card">
      <span className="avatar">{user.displayName.slice(0, 1)}</span>
      <span>
        <strong>{user.displayName}</strong>
        <small>{primaryRole(user.roles)}</small>
      </span>
      <button className="logout-button" onClick={logout} title="退出登录" type="button">
        ↗
      </button>
    </div>
  );
}
