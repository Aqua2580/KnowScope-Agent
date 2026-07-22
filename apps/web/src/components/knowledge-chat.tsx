"use client";

import type {
  AgentCitation,
  AgentStreamEvent,
  AgentStreamStage,
  AgentTraceSummary,
  ConversationDetail,
  MessageFeedbackRating,
} from "@enterprise-qa/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const prompts = [
  "公司的年度体检政策是什么？",
  "研发项目上线需要经过哪些审批？",
  "出差住宿标准和报销时限分别是什么？",
];

interface ChatTurn {
  answer: string;
  assistantMessageId: string | null;
  citations: AgentCitation[];
  error: string | null;
  feedback: MessageFeedbackRating | null;
  id: string;
  question: string;
  stage: AgentStreamStage | null;
  statusMessage: string;
  trace: AgentTraceSummary | null;
  userMessageId: string;
}

interface KnowledgeChatProps {
  initialConversationId?: string;
}

function conversationTurns(conversation: ConversationDetail): ChatTurn[] {
  const turns: ChatTurn[] = [];
  let pendingQuestion: { content: string; id: string } | null = null;
  for (const message of conversation.messages) {
    if (message.role === "USER") {
      if (pendingQuestion) {
        turns.push({
          answer: "",
          assistantMessageId: null,
          citations: [],
          error: "该问题未生成可保存的回答",
          feedback: null,
          id: pendingQuestion.id,
          question: pendingQuestion.content,
          stage: null,
          statusMessage: "上次问答未完成",
          trace: null,
          userMessageId: pendingQuestion.id,
        });
      }
      pendingQuestion = { content: message.content, id: message.id };
    } else {
      turns.push({
        answer: message.content,
        assistantMessageId: message.id,
        citations: message.citations,
        error: null,
        feedback: message.feedback,
        id: message.id,
        question: pendingQuestion?.content ?? "继续之前的话题",
        stage: null,
        statusMessage: "历史回答",
        trace: message.trace,
        userMessageId: pendingQuestion?.id ?? message.id,
      });
      pendingQuestion = null;
    }
  }
  if (pendingQuestion) {
    turns.push({
      answer: "",
      assistantMessageId: null,
      citations: [],
      error: "该问题未生成可保存的回答",
      feedback: null,
      id: pendingQuestion.id,
      question: pendingQuestion.content,
      stage: null,
      statusMessage: "上次问答未完成",
      trace: null,
      userMessageId: pendingQuestion.id,
    });
  }
  return turns;
}

async function readEventStream(
  response: Response,
  onEvent: (event: AgentStreamEvent) => void,
): Promise<void> {
  if (!response.body) throw new Error("浏览器没有收到流式响应");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const consume = (block: string): void => {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (data) onEvent(JSON.parse(data) as AgentStreamEvent);
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
    let boundary = buffer.indexOf("\n\n");
    while (boundary >= 0) {
      consume(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
    if (done) break;
  }
  if (buffer.trim()) consume(buffer);
}

async function responseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (body.message) return body.message;
  } catch {
    // The status-specific fallback below is safer than exposing an upstream body.
  }
  if (response.status === 401) return "请先登录企业账号后再提问";
  if (response.status === 403) return "当前账号没有使用此知识服务的权限";
  if (response.status === 503) return "问答服务尚未配置完成或暂时不可用";
  return "请求失败，请稍后重试";
}

export function KnowledgeChat({ initialConversationId }: KnowledgeChatProps) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>(initialConversationId);
  const [conversationStatus, setConversationStatus] = useState<"ACTIVE" | "ARCHIVED">("ACTIVE");
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(Boolean(initialConversationId));
  const [feedbackSaving, setFeedbackSaving] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setHistoryError(null);
    setConversationId(initialConversationId);
    setConversationStatus("ACTIVE");
    if (!initialConversationId) {
      setTurns([]);
      setLoadingHistory(false);
      return () => {
        cancelled = true;
      };
    }
    setLoadingHistory(true);
    void fetch(`/api/conversations/${encodeURIComponent(initialConversationId)}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseError(response));
        return response.json() as Promise<ConversationDetail>;
      })
      .then((conversation) => {
        if (cancelled) return;
        setTurns(conversationTurns(conversation));
        setConversationStatus(conversation.status);
      })
      .catch((error) => {
        if (!cancelled) {
          setTurns([]);
          setHistoryError(error instanceof Error ? error.message : "会话加载失败");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialConversationId]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  function updateTurn(id: string, update: (turn: ChatTurn) => ChatTurn): void {
    setTurns((current) => current.map((turn) => (turn.id === id ? update(turn) : turn)));
  }

  async function ask(): Promise<void> {
    const question = draft.trim();
    if (!question || activeTurnId || conversationStatus === "ARCHIVED") return;

    const id = crypto.randomUUID();
    setDraft("");
    setActiveTurnId(id);
    setTurns((current) => [
      ...current,
      {
        answer: "",
        assistantMessageId: null,
        citations: [],
        error: null,
        feedback: null,
        id,
        question,
        stage: "authorizing",
        statusMessage: "正在连接企业问答服务",
        trace: null,
        userMessageId: id,
      },
    ]);

    try {
      const response = await fetch("/api/agent/query/stream", {
        body: JSON.stringify({ conversationId, question }),
        headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
        method: "POST",
      });
      if (!response.ok) throw new Error(await responseError(response));

      let receivedTerminalEvent = false;
      await readEventStream(response, (event) => {
        if (event.type === "status") {
          updateTurn(id, (turn) => ({
            ...turn,
            stage: event.stage,
            statusMessage: event.message,
          }));
        } else if (event.type === "text_delta") {
          updateTurn(id, (turn) => ({ ...turn, answer: turn.answer + event.delta }));
        } else if (event.type === "completed") {
          receivedTerminalEvent = true;
          updateTurn(id, (turn) => ({
            ...turn,
            answer: event.response.answer,
            assistantMessageId: event.response.assistantMessageId,
            citations: event.response.citations,
            feedback: null,
            stage: null,
            statusMessage: "回答完成",
            trace: event.response.trace,
            userMessageId: event.response.userMessageId,
          }));
          setConversationId(event.response.conversationId);
          window.dispatchEvent(new Event("knowscope:conversations-updated"));
          router.replace(`/?conversation=${encodeURIComponent(event.response.conversationId)}`, {
            scroll: false,
          });
        } else {
          receivedTerminalEvent = true;
          updateTurn(id, (turn) => ({
            ...turn,
            answer: "",
            error: event.message,
            stage: null,
            statusMessage: "回答失败",
          }));
        }
      });
      if (!receivedTerminalEvent) throw new Error("流式响应意外结束，请重新提问");
    } catch (error) {
      const message = error instanceof Error ? error.message : "请求失败，请稍后重试";
      updateTurn(id, (turn) => ({
        ...turn,
        answer: "",
        error: message,
        stage: null,
        statusMessage: "回答失败",
      }));
    } finally {
      setActiveTurnId(null);
    }
  }

  async function saveFeedback(turn: ChatTurn, rating: MessageFeedbackRating): Promise<void> {
    if (!conversationId || !turn.assistantMessageId || feedbackSaving) return;
    setFeedbackSaving(turn.assistantMessageId);
    try {
      const response = await fetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(turn.assistantMessageId)}/feedback`,
        {
          body: JSON.stringify({ rating }),
          headers: { "Content-Type": "application/json" },
          method: "PUT",
        },
      );
      if (!response.ok) throw new Error(await responseError(response));
      updateTurn(turn.id, (current) => ({ ...current, feedback: rating }));
    } catch (error) {
      updateTurn(turn.id, (current) => ({
        ...current,
        error: error instanceof Error ? error.message : "反馈保存失败",
      }));
    } finally {
      setFeedbackSaving(null);
    }
  }

  return (
    <div className="chat-workspace">
      <header className="topbar">
        <div>
          <span className="eyebrow">KnowScope Agent · 企业知识智能体</span>
          <h1>有依据，才回答。</h1>
        </div>
        <div className="top-actions">
          <span className="privacy-badge"><i />检索前权限校验</span>
          <a className="icon-button help-link" href="/admin" aria-label="知识管理">?</a>
        </div>
      </header>

      {conversationStatus === "ARCHIVED" ? (
        <div className="conversation-notice">该会话已归档，可查看历史内容，但不能继续提问。</div>
      ) : null}
      {historyError ? <div className="conversation-notice error">{historyError}</div> : null}

      <section className={turns.length ? "chat-feed" : "chat-feed empty"} aria-live="polite">
        {loadingHistory ? (
          <div className="history-loading">正在载入会话与可追溯记录…</div>
        ) : turns.length === 0 ? (
          <div className="welcome-grid">
            <div className="intro-block">
              <p className="intro-kicker">今天想了解什么？</p>
              <h2>从公司知识中获得<br />可信、可追溯的答案</h2>
              <p className="intro-copy">
                我会先确认企业身份与文档权限，再调用 SAG 检索证据并由 Pi Agent 组织回答。证据不足时不会猜测。
              </p>
            </div>
            <article className="capability-card">
              <span className="agent-orb">知</span>
              <div>
                <strong>一次提问，经过四层校验</strong>
                <p>企业身份 → 文档权限 → SAG 证据 → 引用校验</p>
              </div>
              <ul>
                <li><span>01</span>无权限文档不会进入模型上下文</li>
                <li><span>02</span>回答实时展示 Agent 当前阶段</li>
                <li><span>03</span>结论附带可追溯的知识来源</li>
              </ul>
            </article>
          </div>
        ) : (
          <div className="turn-list">
            {turns.map((turn) => (
              <article className="chat-turn" key={turn.id}>
                <div className="question-bubble">{turn.question}</div>
                <div className="agent-answer">
                  <div className="answer-head">
                    <span className="agent-orb">知</span>
                    <span>
                      <strong>KnowScope Agent</strong>
                      <small>{turn.statusMessage}</small>
                    </span>
                    {turn.stage ? <span className="live-stage"><i />处理中</span> : null}
                  </div>
                  {turn.answer ? <div className="answer-body">{turn.answer}</div> : null}
                  {turn.stage && !turn.answer ? <div className="answer-skeleton"><i /><i /><i /></div> : null}
                  {turn.error ? (
                    <div className="answer-error" role="alert">
                      <strong>本次问答未完成</strong>
                      <span>{turn.error}</span>
                      {turn.error.includes("登录") ? <a href="/api/auth/login">登录企业账号</a> : null}
                    </div>
                  ) : null}
                  {turn.citations.length ? (
                    <div className="citation-section">
                      <span>引用来源</span>
                      <div className="evidence-row">
                        {turn.citations.map((citation) =>
                          citation.sourceUrl ? (
                            <a href={citation.sourceUrl} key={citation.evidenceId} rel="noreferrer" target="_blank">
                              <span>[{citation.evidenceId}]</span> {citation.title}
                            </a>
                          ) : (
                            <div className="citation-chip" key={citation.evidenceId}>
                              <span>[{citation.evidenceId}]</span> {citation.title}
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                  ) : null}
                  {turn.trace ? (
                    <div className="trace-summary">
                      <span>{turn.trace.modelProvider}/{turn.trace.modelId}</span>
                      <span>{turn.trace.toolCallCount} 次工具调用</span>
                      {turn.trace.totalTokens !== null ? <span>{turn.trace.totalTokens} Tokens</span> : null}
                      <span>{(turn.trace.durationMs / 1000).toFixed(1)} 秒</span>
                    </div>
                  ) : null}
                  {turn.assistantMessageId && !turn.stage ? (
                    <div className="answer-feedback" aria-label="回答反馈">
                      <span>这个回答有帮助吗？</span>
                      <button
                        aria-label="回答有帮助"
                        aria-pressed={turn.feedback === "UP"}
                        className={turn.feedback === "UP" ? "active" : ""}
                        disabled={feedbackSaving === turn.assistantMessageId}
                        onClick={() => void saveFeedback(turn, "UP")}
                        type="button"
                      >赞</button>
                      <button
                        aria-label="回答需要改进"
                        aria-pressed={turn.feedback === "DOWN"}
                        className={turn.feedback === "DOWN" ? "active down" : ""}
                        disabled={feedbackSaving === turn.assistantMessageId}
                        onClick={() => void saveFeedback(turn, "DOWN")}
                        type="button"
                      >踩</button>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
            <div ref={feedEndRef} />
          </div>
        )}
      </section>

      <div className="composer-wrap">
        <div className="suggestions" aria-label="推荐问题">
          {prompts.map((prompt) => (
            <button disabled={Boolean(activeTurnId) || conversationStatus === "ARCHIVED"} key={prompt} onClick={() => setDraft(prompt)} type="button">
              {prompt}
            </button>
          ))}
        </div>
        <div className="composer">
          <textarea
            aria-label="向企业知识库提问"
            disabled={Boolean(activeTurnId) || conversationStatus === "ARCHIVED"}
            maxLength={4000}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void ask();
              }
            }}
            placeholder={
              conversationStatus === "ARCHIVED"
                ? "该会话已归档"
                : activeTurnId
                  ? "Agent 正在处理当前问题…"
                  : "询问制度、流程、项目资料或跨部门知识…"
            }
            rows={2}
            value={draft}
          />
          <button
            aria-label="发送问题"
            className="send-button"
            disabled={Boolean(activeTurnId) || conversationStatus === "ARCHIVED" || draft.trim().length < 2}
            onClick={() => void ask()}
            type="button"
          >
            {activeTurnId ? "·" : "↑"}
          </button>
        </div>
        <div className="composer-meta">
          <span><i className="shield-icon">✓</i> 仅检索你有权限访问的内容</span>
          <span>Enter 发送 · Shift + Enter 换行</span>
        </div>
      </div>
    </div>
  );
}
