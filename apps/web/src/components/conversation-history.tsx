"use client";

import type { ConversationSummary } from "@enterprise-qa/contracts";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface ConversationHistoryProps {
  currentConversationId?: string;
}

export function ConversationHistory({ currentConversationId }: ConversationHistoryProps) {
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "anonymous" | "error">("loading");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/conversations?limit=30", { cache: "no-store" });
      if (response.status === 401) {
        setState("anonymous");
        return;
      }
      if (!response.ok) throw new Error("history unavailable");
      setItems((await response.json()) as ConversationSummary[]);
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("knowscope:conversations-updated", refresh);
    return () => window.removeEventListener("knowscope:conversations-updated", refresh);
  }, [load]);

  return (
    <section className="conversation-history" aria-labelledby="conversation-history-title">
      <div className="history-heading">
        <p id="conversation-history-title">最近会话</p>
        <Link href="/" aria-label="新建会话">＋</Link>
      </div>
      {state === "loading" ? <small>正在加载…</small> : null}
      {state === "anonymous" ? <Link className="history-login" href="/api/auth/login">登录后查看历史会话</Link> : null}
      {state === "error" ? <small>会话历史暂时不可用</small> : null}
      {state === "ready" && items.length === 0 ? <small>还没有历史会话</small> : null}
      {state === "ready" && items.length ? (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <Link
                className={item.id === currentConversationId ? "history-item active" : "history-item"}
                href={`/?conversation=${encodeURIComponent(item.id)}`}
              >
                <span>{item.title}</span>
                <small>{item.status === "ARCHIVED" ? "已归档" : `${item.messageCount} 条消息`}</small>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
