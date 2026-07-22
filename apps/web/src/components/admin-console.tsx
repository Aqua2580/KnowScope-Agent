"use client";

import type {
  KnowledgeAclEffect,
  KnowledgeAclEntry,
  KnowledgeAclPermission,
  KnowledgeAclPrincipalType,
  KnowledgeAdminOverview,
  KnowledgeDocumentSummary,
  KnowledgeSpaceSummary,
} from "@enterprise-qa/contracts";
import { useEffect, useMemo, useState } from "react";

type Dialog = "create" | "upload" | "documents" | "acl" | null;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/admin/knowledge/${path}`, {
    cache: "no-store",
    ...init,
  });
  if (!response.ok) {
    let message = response.status === 401 ? "请先登录知识管理员账号" : "知识管理请求失败";
    try {
      const body = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) message = body.message.join("；");
      else if (body.message) message = body.message;
    } catch {
      // Use the status-specific message above.
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

const statusLabels: Record<KnowledgeDocumentSummary["status"], string> = {
  ARCHIVED: "已归档",
  DELETED: "已删除",
  FAILED: "索引失败",
  PROCESSING: "处理中",
  READY: "可检索",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function AdminConsole() {
  const [overview, setOverview] = useState<KnowledgeAdminOverview | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [selectedSpace, setSelectedSpace] = useState<KnowledgeSpaceSummary | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocumentSummary[]>([]);
  const [acl, setAcl] = useState<KnowledgeAclEntry[]>([]);
  const [visibility, setVisibility] = useState<"PUBLIC" | "RESTRICTED">("RESTRICTED");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  const filteredSpaces = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return overview?.spaces ?? [];
    return (overview?.spaces ?? []).filter((space) =>
      `${space.name} ${space.code} ${space.departmentName ?? ""}`.toLowerCase().includes(keyword),
    );
  }, [overview, search]);

  async function loadOverview(): Promise<void> {
    try {
      setError(null);
      setOverview(await api<KnowledgeAdminOverview>("overview"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "无法加载知识管理概况");
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  async function createSpace(form: HTMLFormElement): Promise<void> {
    const data = new FormData(form);
    await run(async () => {
      await api("spaces", {
        body: JSON.stringify({
          code: data.get("code"),
          departmentId: data.get("departmentId") || undefined,
          description: data.get("description") || undefined,
          name: data.get("name"),
          visibility: data.get("visibility"),
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      setDialog(null);
      await loadOverview();
    });
  }

  async function uploadDocument(form: HTMLFormElement): Promise<void> {
    if (!selectedSpace) return;
    const data = new FormData(form);
    await run(async () => {
      await api(`spaces/${selectedSpace.id}/documents`, { body: data, method: "POST" });
      setDialog(null);
      await loadOverview();
    });
  }

  async function openDocuments(space: KnowledgeSpaceSummary): Promise<void> {
    setSelectedSpace(space);
    setDialog("documents");
    await run(async () => {
      setDocuments(await api<KnowledgeDocumentSummary[]>(`spaces/${space.id}/documents`));
    });
  }

  async function openAcl(space: KnowledgeSpaceSummary): Promise<void> {
    setSelectedSpace(space);
    setVisibility(space.visibility);
    setDialog("acl");
    await run(async () => {
      setAcl(await api<KnowledgeAclEntry[]>(`spaces/${space.id}/acl`));
    });
  }

  async function retryProvision(space: KnowledgeSpaceSummary): Promise<void> {
    await run(async () => {
      await api(`spaces/${space.id}/provision`, { method: "POST" });
      await loadOverview();
    });
  }

  async function changeDocument(document: KnowledgeDocumentSummary, action: "retry" | "archive") {
    await run(async () => {
      await api(`documents/${document.id}/${action}`, { method: "POST" });
      if (selectedSpace) {
        setDocuments(await api<KnowledgeDocumentSummary[]>(`spaces/${selectedSpace.id}/documents`));
      }
      await loadOverview();
    });
  }

  async function deleteDocument(document: KnowledgeDocumentSummary): Promise<void> {
    if (!window.confirm(`确认永久删除“${document.title}”及其对象存储文件吗？`)) return;
    await run(async () => {
      await api(`documents/${document.id}`, { method: "DELETE" });
      if (selectedSpace) {
        setDocuments(await api<KnowledgeDocumentSummary[]>(`spaces/${selectedSpace.id}/documents`));
      }
      await loadOverview();
    });
  }

  async function saveAcl(): Promise<void> {
    if (!selectedSpace) return;
    await run(async () => {
      await api(`spaces/${selectedSpace.id}`, {
        body: JSON.stringify({ visibility }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
      });
      await api(`spaces/${selectedSpace.id}/acl`, {
        body: JSON.stringify({
          entries: acl.map(({ effect, permission, principalId, principalType }) => ({
            effect,
            permission,
            principalId,
            principalType,
          })),
        }),
        headers: { "Content-Type": "application/json" },
        method: "PUT",
      });
      setDialog(null);
      await loadOverview();
    });
  }

  function addAclRule(input: {
    effect: KnowledgeAclEffect;
    permission: KnowledgeAclPermission;
    principalId: string | null;
    principalName: string;
    principalType: KnowledgeAclPrincipalType;
  }): void {
    const duplicate = acl.some(
      (entry) =>
        entry.principalType === input.principalType &&
        entry.principalId === input.principalId &&
        entry.permission === input.permission &&
        entry.effect === input.effect,
    );
    if (duplicate) {
      setError("这条权限规则已经存在");
      return;
    }
    setAcl((current) => [...current, { id: crypto.randomUUID(), ...input }]);
  }

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }

  const metrics = overview?.metrics;
  return (
    <div className="admin-workspace">
      <header className="topbar admin-topbar">
        <div>
          <span className="eyebrow">知识控制台</span>
          <h1>知识资产与权限</h1>
        </div>
        <div className="admin-actions">
          <button className="secondary-button" onClick={() => setDialog("create")} type="button">＋ 新建空间</button>
          <button
            className="primary-button"
            disabled={!overview?.spaces.some((space) => space.status === "ACTIVE")}
            onClick={() => {
              setSelectedSpace(overview?.spaces.find((space) => space.status === "ACTIVE") ?? null);
              setDialog("upload");
            }}
            type="button"
          >
            ＋ 上传文档
          </button>
        </div>
      </header>

      {error ? (
        <div className="admin-error" role="alert">
          <span>{error}</span>
          {error.includes("登录") ? <a href="/api/auth/login?returnTo=/admin">登录管理员账号</a> : null}
        </div>
      ) : null}

      <section className="metric-grid" aria-label="知识库概况">
        <article><span>有效知识空间</span><strong>{metrics?.activeSpaces ?? "—"}</strong><small>按当前企业隔离</small></article>
        <article><span>文档总数</span><strong>{metrics?.totalDocuments ?? "—"}</strong><small>{metrics?.readyDocuments ?? 0} 份可检索</small></article>
        <article><span>处理中</span><strong>{metrics?.processingDocuments ?? "—"}</strong><small>Outbox异步索引</small></article>
        <article><span>索引失败</span><strong>{metrics?.failedDocuments ?? "—"}</strong><small>可在文档面板重试</small></article>
      </section>

      <section className="admin-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Knowledge spaces</p>
            <h2>知识空间</h2>
          </div>
          <div className="panel-tools">
            <label>
              <span className="sr-only">搜索知识空间</span>
              <input onChange={(event) => setSearch(event.target.value)} placeholder="搜索知识空间" value={search} />
            </label>
            <button disabled={busy} onClick={() => void loadOverview()} type="button">刷新</button>
          </div>
        </div>

        <div className="space-table" role="table" aria-label="知识空间列表">
          <div className="table-row table-header" role="row">
            <span>知识空间</span><span>所属范围</span><span>文档</span><span>状态</span><span>操作</span>
          </div>
          {filteredSpaces.map((space) => (
            <div className="table-row" key={space.id} role="row">
              <span className="space-name"><i className="space-icon green">▤</i><span><b>{space.name}</b><small>{space.code}</small></span></span>
              <span>{space.departmentName ?? "全体员工"}<small>{space.visibility === "PUBLIC" ? "公开" : "受限"}</small></span>
              <span>{space.documentCount}<small>{space.readyDocumentCount} 可检索</small></span>
              <span>
                <i className={`health-dot ${space.failedDocumentCount || !space.sagProvisioned ? "warn" : "ok"}`} />
                {!space.sagProvisioned ? "待配置SAG" : space.failedDocumentCount ? `${space.failedDocumentCount} 份失败` : "正常"}
              </span>
              <span className="row-actions">
                <button className="text-button" onClick={() => void openDocuments(space)} type="button">文档</button>
                <button className="text-button" onClick={() => void openAcl(space)} type="button">权限</button>
                {!space.sagProvisioned ? <button className="text-button" onClick={() => void retryProvision(space)} type="button">配置SAG</button> : null}
              </span>
            </div>
          ))}
          {overview && filteredSpaces.length === 0 ? <div className="empty-table">没有匹配的知识空间</div> : null}
        </div>
      </section>

      <p className="data-note">管理数据来自MySQL；文档内容保存在MinIO，SAG只接收规范化文本与授权后的Source范围。</p>

      {dialog === "create" ? (
        <AdminDialog title="新建知识空间" onClose={() => setDialog(null)}>
          <form onSubmit={(event) => { event.preventDefault(); void createSpace(event.currentTarget); }}>
            <FormField label="空间名称"><input name="name" required maxLength={255} /></FormField>
            <FormField label="空间编码"><input name="code" pattern="[a-z][a-z0-9-]{2,63}" placeholder="例如 finance-policy" required /></FormField>
            <FormField label="所属部门">
              <select name="departmentId"><option value="">不限定部门</option>{overview?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            </FormField>
            <FormField label="可见性"><select name="visibility"><option value="RESTRICTED">受限</option><option value="PUBLIC">企业公开</option></select></FormField>
            <FormField label="说明"><textarea name="description" rows={3} /></FormField>
            <DialogActions busy={busy} onCancel={() => setDialog(null)} submit="创建并配置SAG" />
          </form>
        </AdminDialog>
      ) : null}

      {dialog === "upload" ? (
        <AdminDialog title="上传知识文档" onClose={() => setDialog(null)}>
          <form onSubmit={(event) => { event.preventDefault(); void uploadDocument(event.currentTarget); }}>
            <FormField label="知识空间">
              <select value={selectedSpace?.id ?? ""} onChange={(event) => setSelectedSpace(overview?.spaces.find((space) => space.id === event.target.value) ?? null)}>
                {overview?.spaces.filter((space) => space.status === "ACTIVE").map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}
              </select>
            </FormField>
            <FormField label="显示标题"><input name="title" maxLength={500} placeholder="不填则使用文件名" /></FormField>
            <FormField label="密级"><select name="classification"><option value="INTERNAL">内部</option><option value="PUBLIC">公开</option><option value="CONFIDENTIAL">机密</option></select></FormField>
            <FormField label="文件"><input accept=".txt,.md,.markdown,.csv,.json" name="file" required type="file" /><small>当前支持UTF-8文本、Markdown、CSV和JSON，最大10MB。</small></FormField>
            <DialogActions busy={busy} onCancel={() => setDialog(null)} submit="上传并开始索引" />
          </form>
        </AdminDialog>
      ) : null}

      {dialog === "documents" && selectedSpace ? (
        <AdminDialog title={`${selectedSpace.name} · 文档`} onClose={() => setDialog(null)} wide>
          <div className="document-list">
            {documents.map((document) => (
              <article key={document.id}>
                <div><strong>{document.title}</strong><small>v{document.versionNumber} · {formatBytes(document.byteSize)} · {document.mediaType}</small></div>
                <span className={`document-status ${document.status.toLowerCase()}`}>{statusLabels[document.status]}</span>
                <div className="document-actions">
                  {document.status === "FAILED" || document.status === "ARCHIVED" ? <button onClick={() => void changeDocument(document, "retry")} type="button">重试</button> : null}
                  {document.status !== "ARCHIVED" ? <button onClick={() => void changeDocument(document, "archive")} type="button">归档</button> : null}
                  <button className="danger-button" onClick={() => void deleteDocument(document)} type="button">删除</button>
                </div>
                {document.lastError ? <p>{document.lastError}</p> : null}
              </article>
            ))}
            {!documents.length ? <div className="dialog-empty">该空间还没有文档</div> : null}
          </div>
        </AdminDialog>
      ) : null}

      {dialog === "acl" && selectedSpace ? (
        <AdminDialog title={`${selectedSpace.name} · 权限`} onClose={() => setDialog(null)} wide>
          <FormField label="空间可见性"><select value={visibility} onChange={(event) => setVisibility(event.target.value as "PUBLIC" | "RESTRICTED")}><option value="RESTRICTED">受限：必须命中ALLOW规则</option><option value="PUBLIC">公开：全体员工可读，DENY仍优先</option></select></FormField>
          <AclEditor acl={acl} overview={overview} onAdd={addAclRule} onRemove={(id) => setAcl((current) => current.filter((entry) => entry.id !== id))} />
          <DialogActions busy={busy} onCancel={() => setDialog(null)} onSubmit={() => void saveAcl()} submit="保存权限" />
        </AdminDialog>
      ) : null}
    </div>
  );
}

function AdminDialog({ children, onClose, title, wide = false }: { children: React.ReactNode; onClose: () => void; title: string; wide?: boolean }) {
  return <div className="dialog-backdrop" role="presentation"><section aria-label={title} aria-modal="true" className={`admin-dialog ${wide ? "wide" : ""}`} role="dialog"><header><div><span className="eyebrow">Knowledge management</span><h2>{title}</h2></div><button aria-label="关闭" onClick={onClose} type="button">×</button></header>{children}</section></div>;
}

function FormField({ children, label }: { children: React.ReactNode; label: string }) {
  return <label className="form-field"><span>{label}</span>{children}</label>;
}

function DialogActions({ busy, onCancel, onSubmit, submit }: { busy: boolean; onCancel: () => void; onSubmit?: () => void; submit: string }) {
  return <div className="dialog-actions"><button disabled={busy} onClick={onCancel} type="button">取消</button><button className="primary-button" disabled={busy} onClick={onSubmit} type={onSubmit ? "button" : "submit"}>{busy ? "处理中…" : submit}</button></div>;
}

function AclEditor({ acl, onAdd, onRemove, overview }: { acl: KnowledgeAclEntry[]; onAdd: (entry: { effect: KnowledgeAclEffect; permission: KnowledgeAclPermission; principalId: string | null; principalName: string; principalType: KnowledgeAclPrincipalType }) => void; onRemove: (id: string) => void; overview: KnowledgeAdminOverview | null }) {
  const [type, setType] = useState<"ALL_EMPLOYEES" | "DEPARTMENT" | "ROLE">("DEPARTMENT");
  const options = type === "DEPARTMENT" ? overview?.departments ?? [] : type === "ROLE" ? overview?.roles ?? [] : [];
  const [principalId, setPrincipalId] = useState("");
  const [permission, setPermission] = useState<KnowledgeAclPermission>("READ");
  const [effect, setEffect] = useState<KnowledgeAclEffect>("ALLOW");
  useEffect(() => { setPrincipalId(options[0]?.id ?? ""); }, [type, overview]);
  return <div className="acl-editor"><div className="acl-rule-form"><select value={type} onChange={(event) => setType(event.target.value as typeof type)}><option value="ALL_EMPLOYEES">全体员工</option><option value="DEPARTMENT">部门</option><option value="ROLE">角色</option></select>{type !== "ALL_EMPLOYEES" ? <select value={principalId} onChange={(event) => setPrincipalId(event.target.value)}>{options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select> : null}<select value={permission} onChange={(event) => setPermission(event.target.value as KnowledgeAclPermission)}><option value="READ">读取</option><option value="MANAGE">管理</option></select><select value={effect} onChange={(event) => setEffect(event.target.value as KnowledgeAclEffect)}><option value="ALLOW">允许</option><option value="DENY">拒绝</option></select><button onClick={() => { const option = options.find((item) => item.id === principalId); onAdd({ effect, permission, principalId: type === "ALL_EMPLOYEES" ? null : principalId, principalName: type === "ALL_EMPLOYEES" ? "全体员工" : option?.name ?? "未知主体", principalType: type }); }} type="button">添加规则</button></div><div className="acl-list">{acl.map((entry) => <div key={entry.id}><span>{entry.effect === "DENY" ? "拒绝" : "允许"}</span><strong>{entry.principalName}</strong><small>{entry.permission === "MANAGE" ? "管理" : "读取"}</small><button onClick={() => onRemove(entry.id)} type="button">移除</button></div>)}{!acl.length ? <p>暂无显式ACL规则</p> : null}</div></div>;
}
