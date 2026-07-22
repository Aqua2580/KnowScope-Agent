import { AppShell } from "../components/app-shell";
import { ChatComposer } from "../components/chat-composer";

export default function AskPage() {
  return (
    <AppShell active="ask">
      <header className="topbar">
        <div>
          <span className="eyebrow">企业知识 Agent</span>
          <h1>有依据，才回答。</h1>
        </div>
        <div className="top-actions">
          <span className="privacy-badge"><i />权限范围已同步</span>
          <button className="icon-button" type="button" aria-label="帮助">?</button>
        </div>
      </header>

      <section className="conversation" aria-label="当前对话">
        <div className="intro-block">
          <p className="intro-kicker">今天想了解什么？</p>
          <h2>从公司知识中获得<br />可信、可追溯的答案</h2>
          <p className="intro-copy">
            我会在你的授权范围内检索制度、流程和项目资料。每项结论都附带原文来源，证据不足时不会猜测。
          </p>
        </div>

        <article className="answer-preview">
          <div className="answer-head">
            <span className="agent-orb">知</span>
            <span>
              <strong>回答示例</strong>
              <small>基于 3 份授权文档</small>
            </span>
            <span className="strategy-chip">多跳检索</span>
          </div>
          <p>
            员工出差住宿标准由目的地城市等级与员工职级共同决定；完成行程后，应在制度规定期限内提交报销材料。
            最终标准以当前生效版本为准。
          </p>
          <div className="evidence-row">
            <button type="button"><span>[E1]</span> 差旅管理制度 · 第 4.2 节</button>
            <button type="button"><span>[E2]</span> 财务报销规范 · 2026 版</button>
          </div>
        </article>
      </section>

      <ChatComposer />
    </AppShell>
  );
}
