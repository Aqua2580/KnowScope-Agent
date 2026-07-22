# Enterprise Knowledge Agent

面向公司全体员工的权限感知企业知识问答平台。项目使用 Pi Agent 作为问答编排运行时，使用 SAG 作为独立知识检索内核，并由自研控制面负责组织、部门、角色、知识空间、文档权限、引用校验、审计与评测。

> 当前状态：身份验证与检索前 ACL 闭环。仓库尚未宣称生产就绪，README 中的性能与质量数据将在真实评测完成后补充。

## Architecture

- `apps/api`: NestJS 模块化主应用和 Pi Agent Runtime
- `apps/web`: Next.js 员工问答端与管理端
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

OIDC/JWKS 验签、组织隔离和 ACL 拒绝优先规则见 [`docs/security-model.md`](docs/security-model.md)。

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
docker compose config
```

当前实际验证结果和环境限制记录在 [`docs/progress.md`](docs/progress.md)。

## Roadmap

- Week 1: 工程基线、身份与领域模型、基础设施
- Week 2: SAG 文档导入和检索契约
- Week 3: Pi Agent Runtime 与 DeepSeek Provider
- Week 4: 检索前 ACL
- Week 5: 员工端、管理端和文档生命周期
- Week 6: 合成数据与离线评测
- Week 7: 审计、可观测性、可靠性和安全测试
- Week 8: 基准测试、文档和简历证据
