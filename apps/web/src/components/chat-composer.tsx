"use client";

import { useState } from "react";

const prompts = [
  "公司的年度体检政策是什么？",
  "研发项目上线需要经过哪些审批？",
  "出差住宿标准和报销时限分别是什么？",
];

export function ChatComposer() {
  const [question, setQuestion] = useState("");
  const [notice, setNotice] = useState("");

  function submit(): void {
    if (!question.trim()) return;
    setNotice("问答 API 将在身份与检索服务就绪后开放；当前界面用于验证产品信息结构。");
  }

  return (
    <div className="composer-wrap">
      <div className="suggestions" aria-label="推荐问题">
        {prompts.map((prompt) => (
          <button key={prompt} onClick={() => setQuestion(prompt)} type="button">
            {prompt}
          </button>
        ))}
      </div>
      <div className="composer">
        <textarea
          aria-label="向企业知识库提问"
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="询问制度、流程、项目资料或跨部门知识…"
          rows={2}
          value={question}
        />
        <button aria-label="发送问题" className="send-button" onClick={submit} type="button">
          ↑
        </button>
      </div>
      <div className="composer-meta">
        <span><i className="shield-icon">✓</i> 仅检索你有权限访问的内容</span>
        <span>Enter 发送 · Shift + Enter 换行</span>
      </div>
      {notice ? <p className="build-notice" role="status">{notice}</p> : null}
    </div>
  );
}
