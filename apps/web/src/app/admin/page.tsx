import { AppShell } from "../../components/app-shell";

const spaces = [
  { department: "全员", documents: 46, name: "公司公共知识", status: "正常", tone: "green" },
  { department: "人力资源部", documents: 31, name: "人力制度", status: "正常", tone: "violet" },
  { department: "财务部", documents: 28, name: "财务规范", status: "2 份待更新", tone: "amber" },
  { department: "研发部", documents: 84, name: "研发知识库", status: "正常", tone: "blue" },
];

export default function AdminPage() {
  return (
    <AppShell active="admin">
      <header className="topbar admin-topbar">
        <div>
          <span className="eyebrow">知识控制台</span>
          <h1>知识资产与权限</h1>
        </div>
        <button className="primary-button" type="button">＋ 上传文档</button>
      </header>

      <section className="metric-grid" aria-label="知识库概况">
        <article><span>知识空间</span><strong>6</strong><small>覆盖 4 个部门</small></article>
        <article><span>有效文档</span><strong>189</strong><small>本周新增 12 份</small></article>
        <article><span>索引健康度</span><strong>98.9%</strong><small>2 份文档待处理</small></article>
        <article><span>近 7 日问答</span><strong>1,284</strong><small>有效引用率待评测</small></article>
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
              <input placeholder="搜索知识空间" />
            </label>
            <button type="button">筛选</button>
          </div>
        </div>

        <div className="space-table" role="table" aria-label="知识空间列表">
          <div className="table-row table-header" role="row">
            <span>知识空间</span><span>所属范围</span><span>文档</span><span>状态</span><span>操作</span>
          </div>
          {spaces.map((space) => (
            <div className="table-row" key={space.name} role="row">
              <span className="space-name"><i className={`space-icon ${space.tone}`}>▤</i>{space.name}</span>
              <span>{space.department}</span>
              <span>{space.documents}</span>
              <span><i className={`health-dot ${space.status === "正常" ? "ok" : "warn"}`} />{space.status}</span>
              <span><button className="text-button" type="button">管理权限</button></span>
            </div>
          ))}
        </div>
      </section>

      <p className="data-note">当前统计为合成演示数据；正式指标将在真实导入与评测完成后生成。</p>
    </AppShell>
  );
}
