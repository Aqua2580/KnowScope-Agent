# KnowScope Agent（知域智能体）

面向公司全体员工的权限感知企业知识问答平台。项目使用 Pi Agent 作为问答编排运行时，使用 SAG 作为独立知识检索内核，并由自研控制面负责组织、部门、角色、知识空间、文档权限、引用校验、审计与评测。

> 当前状态：身份验证、检索前ACL、Web BFF、SSE流式问答、知识空间/文档生命周期、会话持久化、反馈、脱敏审计、合成评测、请求追踪、依赖就绪检查和容器化基线已形成代码闭环。仓库尚未宣称生产就绪，冒烟报告不能作为真实模型指标。

## Architecture

- `apps/api`: NestJS 模块化主应用和 Pi Agent Runtime
- `apps/web`: Next.js 员工问答端、管理端，以及 Keycloak PKCE/令牌代理 BFF
- `packages/contracts`: 前后端共享的稳定接口类型
- `database/migrations`: MySQL 迁移
- `docs`: 架构、决策和验收记录
- `compose.yaml`: 本地 MySQL、Redis、Keycloak、MinIO、Elasticsearch、固定版本 SAG API

SAG 以固定版本独立部署，应用只通过 `SAG_API_BASE_URL` 调用其 REST API，不 Fork 上游源码。

## Core boundaries

1. 权限必须在检索前计算，未经授权的 source/document id 不得发送给 SAG。
2. SAG 只返回证据，不生成本系统最终答案。
3. Pi Agent 只使用项目注册的企业知识工具，不开放 shell、文件写入等编程工具。
4. 每个最终引用必须通过服务端证据注册表校验。
5. 所有演示公司、员工和知识文档均为合成数据。

员工端不直接使用 Pi Web 的 Coding Agent 后端；只采用实时聊天和 Agent 状态交互思路。访问令牌保存在服务端可读的 `HttpOnly` Cookie，SAG 仍只能由 NestJS 通过授权后的 `search_knowledge` 工具调用。

OIDC/JWKS 验签、组织隔离和 ACL 拒绝优先规则见 [`docs/security-model.md`](docs/security-model.md)。
Web 登录、SSE 协议和 Pi Web 边界见 [`docs/web-bff-and-streaming.md`](docs/web-bff-and-streaming.md)。
知识空间、MinIO、Outbox、SAG同步和文档状态机见[`docs/knowledge-lifecycle.md`](docs/knowledge-lifecycle.md)。
多轮会话、运行锁、消息反馈、Token统计和审计边界见[`docs/conversation-audit.md`](docs/conversation-audit.md)。
合成知识、20案例评测集、质量门禁和真实采集流程见[`docs/evaluation.md`](docs/evaluation.md)。
生产部署样例见[`docs/deployment.md`](docs/deployment.md)，故障处置见[`docs/operations-runbook.md`](docs/operations-runbook.md)。
简历描述与演示流程见[`docs/resume-project.md`](docs/resume-project.md)和[`docs/demo-script.md`](docs/demo-script.md)。

## Local development

1. 复制 `.env.example` 为 `.env` 并替换本地密钥。
2. 启动基础设施：`pnpm infra:up`。
3. 安装依赖：`pnpm install`。
4. 启动应用：`pnpm dev`。

API 默认地址为 `http://localhost:4000`，Web 默认地址为 `http://localhost:3000`。

具体填写项见 [`docs/information-checklist.md`](docs/information-checklist.md)，SAG 固定版本、接口和 ACL 边界见 [`docs/sag-integration.md`](docs/sag-integration.md)。

DeepSeek 默认模型为 `deepseek-v4-flash`。Pi Agent 通过内置 `deepseek` Provider 读取该模型，密钥仅通过运行环境注入。

## Verification

```bash
pnpm check
pnpm security:scan
pnpm eval:smoke
docker compose config
```

当前实际验证结果和环境限制记录在 [`docs/progress.md`](docs/progress.md)。

生产覆盖层的静态配置检查与启动方式见部署文档；生产环境会拒绝示例密钥、开发数据库密码和非HTTPS的OIDC/Web地址。

评测框架冒烟验证：`pnpm eval:smoke`。真实评测按顺序执行`pnpm eval:seed`、`pnpm eval:collect`和`pnpm eval:score`，所需短期令牌只通过环境变量注入。

## 8周路线状态

- Week 1: 工程基线、身份与领域模型、基础设施
- Week 2: SAG 文档导入和检索契约
- Week 3: Pi Agent Runtime 与 DeepSeek Provider
- Week 4: 检索前 ACL
- Week 5: 员工端、管理端、文档生命周期和持久化会话
- Week 6: 合成数据与离线评测
- Week 7: 可观测性、可靠性和安全测试
- Week 8: 基准测试、文档和简历证据

八周计划对应的代码与文档阶段已经完成。剩余工作是恢复Docker/WSL后执行真实Keycloak、MySQL、MinIO、SAG、Embedding与DeepSeek端到端验收，并生成可用于简历的LIVE评测指标。
