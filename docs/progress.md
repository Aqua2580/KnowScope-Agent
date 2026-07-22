# 实施进度

## 2026-07-21 — Week 1 baseline

### Verified

- TypeScript workspace created with NestJS API, Next.js Web, and shared contracts.
- Pi Agent `0.80.10` compiles with a request-scoped SAG knowledge tool and all built-in coding tools disabled.
- DeepSeek's current `deepseek-v4-flash` model exists in the pinned Pi model catalog.
- Citation validation rejects unknown citations and grounded answers without citations.
- `pnpm typecheck` passes for all TypeScript packages.
- API unit tests pass: 3 tests across 1 test file.
- Production builds pass for contracts, API, employee UI, and admin UI.
- Compiled NestJS API starts successfully; `/api/v1/health/live` returns HTTP 200 and `/docs` returns HTTP 200.
- Keycloak realm JSON parses successfully.
- `docker compose config --quiet` passes.
- Git repository initialized on branch `main`.

### Not yet verified

- MySQL bootstrap migration has not run against a live MySQL container.
- Keycloak realm import and OIDC login have not run end to end.
- SAG has not been deployed or called against a real indexed document.
- DeepSeek has not been called because no API key was supplied.
- Employee and admin UI production builds pass, but browser interaction QA is deferred.

### Environment limitation

Docker Desktop cannot start its Linux engine on this machine because the installed WSL component is outdated. Docker logs report `WSL update required`. Both `wsl --update --web-download` and the standard `wsl --update` path failed under the current Windows/network policy. Container acceptance must be repeated after WSL is updated by an administrator or Windows Update.

## 2026-07-22 — SAG adapter and durable ingest boundary

### Implemented

- SAG V2 upstream is pinned to commit `f655489a8cf9e8c8ebba35c9a6c3614bb51deae6` in Compose and the adapter contract document.
- The typed SAG client implements source creation, document listing, text ingest, status lookup, deletion, and source-scoped search.
- SAG response parsing now follows the actual V2 `SectionOut` and `DocumentOut` schemas.
- Knowledge space/SAG source is the minimum ACL unit. Unresolved document-level denies fail closed because SAG V2 search sections do not expose `document_id`.
- The document sync service uses version id + SHA-256 deterministic filenames for ingest crash recovery and status polling.
- MySQL outbox events now have organization ownership and a unique deduplication key.
- A user-facing configuration checklist distinguishes required secrets, one-time SAG identity setup, optional product choices, and later production settings.

### Verified

- `pnpm check` passes across contracts, API, and Web.
- API test suite passes: 11 tests across 3 files.
- NestJS compiled runtime starts and `/api/v1/health/live` returns HTTP 200 after the environment validator change.
- `docker compose config --quiet` accepts the pinned SAG build context and service definition.

### Acceptance still blocked by local environment

- Live SAG build, first-user registration, document indexing, and deletion cannot run until Docker Desktop's WSL backend is updated.
- Live embedding and DeepSeek calls require local `.env` credentials; no secret is required for isolated contract tests.

## 2026-07-22 — OIDC identity and pre-retrieval ACL

### Implemented

- Added pinned `jose` `6.2.4` JWT verification using the configured Keycloak issuer JWKS.
- Access tokens must pass RS256 signature, issuer, audience, expiry, and subject validation.
- Added the protected `POST /api/v1/agent/query` endpoint; request DTOs contain no authorization identifiers.
- Added a transactional MySQL ACL snapshot repository for active user, organization, department, role, space, and ACL state.
- Added application policy evaluation with organization isolation and `READ DENY` precedence.
- Added stable synthetic Keycloak subject ids, API audience mapping, demo users, memberships, roles, spaces, and ACL seed data.
- Changed MySQL initialization to execute the ordered migration directory.

### Verified in isolation

- Full workspace `pnpm check` passes; API tests pass: 19 tests across 7 files.
- Real RSA-signed JWT verification succeeds through a test JWKS endpoint.
- A correctly signed token with the wrong audience is rejected.
- Missing Bearer tokens and unprovisioned users are rejected.
- Public and matching department spaces are allowed.
- User deny overrides role allow; cross-organization rows fail closed.
- The query controller derives SAG source scope only from the verified subject and MySQL policy.
- The compiled API starts, advertises `/api/v1/agent/query` in OpenAPI, and returns HTTP 401 without a Bearer token.

### Live acceptance pending

- Keycloak import, Authorization Code + PKCE login, audience claim, and MySQL ACL queries require live containers.
- The database seed intentionally leaves `sag_source_id` empty until each knowledge space is provisioned in SAG.

## 2026-07-22 — 员工端 BFF 与流式问答

### 已实现

- 增加 Next.js 服务端 BFF，使用 Keycloak Authorization Code + PKCE 完成登录。
- 访问令牌和刷新令牌保存在 `HttpOnly`、`SameSite=Lax` Cookie，不暴露给浏览器脚本。
- BFF 验证访问令牌的 RS256 签名、issuer、audience、有效期和 subject，并支持令牌刷新与 Keycloak 退出登录。
- 增加受保护的 `POST /api/v1/agent/query/stream`，按 SSE 输出权限确认、问题分析、SAG 检索、答案生成和最终结果。
- 员工端从静态原型升级为真实 API 客户端，支持流式回答、处理阶段、错误状态、引用来源和 trace 摘要。
- 明确 Pi Web 只作为交互参考，不引入 Bash、文件系统、Worktree、模型密钥或其 Pi Session 后端。

### 已验证

- Contracts、API 和 Web TypeScript 类型检查通过。
- API 测试通过：7 个测试文件，共 20 个测试。
- Contracts 与 NestJS API 编译通过。
- Next.js 生产构建通过，生成 4 个认证路由和 1 个 Agent SSE 代理路由。

### 仍需真实环境验收

- Keycloak PKCE 回调、Cookie 刷新和退出登录需要可用的 Keycloak 容器。
- 完整 SSE 回答需要 MySQL、SAG、Embedding 和 DeepSeek 均已配置。
- 浏览器端的真实身份切换与多角色可见性演示，需要 Docker Desktop 的 WSL 后端恢复后执行。

## 2026-07-22 — 知识管理与文档生命周期

### 已实现

- 增加知识管理模块，管理请求在Keycloak验签后还会通过MySQL应用角色进行二次授权。
- 实现知识空间创建、更新、归档状态、SAG Source配置和失败重试。
- 实现空间ACL查询与原子替换，ACL主体必须属于当前企业，更新后递增`acl_version`。
- 增加MinIO/S3对象存储适配器，分别保存原始文件和规范化Markdown。
- 实现TXT、Markdown、CSV、JSON的UTF-8提取边界，并对PDF、DOCX等未注册解析器明确拒绝。
- 使用MySQL事务创建文档、版本和`DOCUMENT_UPSERT` Outbox事件，数据库失败时补偿删除已上传对象。
- 实现Outbox Worker、确定性SAG文件名、异步状态轮询、三次重试、指数退避和失败状态落库。
- 实现文档重试、归档、SAG远端删除、MinIO对象删除和MySQL软删除。
- 处理“索引过程中被归档”的竞态：本地状态变化后，Worker会清理刚创建的SAG远端文档。
- 管理端改为真实BFF/API客户端，支持动态指标、空间创建、文档上传、文档状态操作和ACL编辑。

### 已验证

- Contracts、API和Web TypeScript类型检查通过。
- API测试通过：9个测试文件，共27个测试。
- Contracts和NestJS API编译通过。
- Next.js生产构建通过，新增动态管理BFF路由`/api/admin/knowledge/[...path]`。
- `docker compose config --quiet`通过。
- 管理端匿名状态、新建空间表单、桌面布局和移动DOM结构通过浏览器验收，控制台无错误或警告。

### 按用户要求暂时忽略的真实验收

- MySQL迁移`000003_knowledge_lifecycle.sql`尚未在容器中执行。
- MinIO原文件/规范化文本写入、SAG Source配置和真实索引轮询尚未端到端运行。
- Keycloak知识管理员登录后的完整管理操作仍需Docker/WSL恢复后补验。

## 2026-07-22 — KnowScope Agent会话、反馈与审计

### 已实现

- 产品名称统一为`KnowScope Agent（知域智能体）`，更新员工端、API标题、README和中文设计文档。
- 增加MySQL会话编排：新建/恢复会话、最近12条角色化历史、单会话运行锁、5分钟陈旧锁恢复和会话归档。
- 历史回答只用于多轮指代理解；系统提示词要求当前企业事实仍必须重新调用授权后的SAG检索。
- 用户问题在Agent运行前持久化；成功后原子保存助手回答、引用、Trace、Pi Agent实际usage和耗时；失败时记录稳定失败码并释放运行锁。
- 增加员工个人会话列表、会话详情、归档和回答赞/踩接口，所有查询同时校验企业与用户所有权。
- 增加Next.js同源会话BFF、历史会话侧栏、历史恢复、Token摘要、归档只读状态和回答反馈交互。
- 审计日志不保存原始问题/回答，只保存问题长度、SHA-256和运行指标；递归遮盖令牌、密码、Cookie、Bearer和常见API Key形态。

### 已验证

- API和Web TypeScript类型检查通过。
- API测试通过：11个测试文件，共32个测试。
- Contracts和NestJS API生产编译通过。
- Next.js生产构建已完成代码编译；后续类型检查子进程被Windows沙箱以`spawn EPERM`阻止，因此本轮不把完整Web生产构建标记为通过。

### 按用户要求暂时忽略的真实验收

- MySQL迁移`000004_conversation_observability.sql`尚未在容器中执行。
- 多企业/多员工真实会话隔离、Keycloak登录后的历史恢复尚未端到端运行。
- DeepSeek返回的实际Token与成本、SAG真实多轮追问仍需配置密钥和恢复Docker后补验。

## 2026-07-22 — 合成评测与质量门禁

### 已实现

- 增加`knowscope-synthetic-v1`合成数据集：6份跨公共、人力、财务、研发和行政空间的中文文档。
- 补齐行政员工的MySQL和Keycloak合成身份，形成仅公共、人力、财务、研发、行政五类评测主体。
- 增加20个JSONL案例，覆盖直接问答、多轮指代、多文档组合、越权诱导和知识不足拒答。
- 实现确定性评分器，计算决策准确率、事实召回、授权引用精确率、引用覆盖、拒答准确率、权限泄漏率和错误率。
- 增加版本化质量门禁；未授权引用或禁止事实出现在答案中都会计为权限泄漏，缺失结果会计为运行错误。
- 增加`eval:seed`幂等知识导入、`eval:collect`多身份真实API采集、`eval:score`真实报告生成和`eval:smoke`固定冒烟验证。
- 所有评测Token只从进程环境读取，不写入结果；真实结果和报告默认被`.gitignore`排除。
- 冒烟模式隐藏延迟、Token和成本，报告明确声明不能作为线上模型效果或简历性能数据。

### 已验证

- 冒烟评测成功读取20个案例并生成Markdown/JSON报告，质量门禁代码路径通过。
- API测试通过：12个测试文件，共35个测试；包含未授权引用、禁止事实泄漏和缺失结果测试。
- API与Web TypeScript类型检查通过，NestJS API生产编译通过。
- Keycloak Realm、知识Manifest和质量门禁JSON格式校验通过。

### 暂未执行的真实评测

- 按用户要求继续忽略Docker/WSL和真实密钥，本阶段没有上传合成文档到MinIO/SAG，也没有调用DeepSeek。
- 当前`smoke-report`中的100%只说明固定夹具与评测契约一致，不代表模型准确率。
- 只有完成`eval:seed → eval:collect → eval:score`后生成的`LIVE`报告，才可以在注明20例合成集、模型和运行环境的前提下形成简历指标。

## 2026-07-22 — 最终阶段：可靠性、安全与交付收口

### 已实现

- 增加受格式约束的`X-Request-ID`、基础安全响应头和统一异常过滤器；5xx响应不再暴露底层异常详情。
- 将`/health/ready`从占位接口升级为MySQL、OIDC、SAG、MinIO和LLM配置检查，依赖未就绪返回503；`live`保持无依赖进程检查。
- 为单次Pi Agent运行和所有SAG请求增加默认超时，超时后中止会话或网络请求并返回安全错误。
- 生产配置拒绝示例模型/SAG/MinIO密钥、开发数据库密码和非HTTPS的OIDC/Web地址。
- 增加仓库安全扫描，检查秘密文件名、私钥、常见Token形态、合成知识声明和冒烟报告口径；CI新增安全扫描与评测冒烟门禁。
- 增加API/Web多阶段Dockerfile、生产Compose覆盖层、非root运行、健康检查和强制生产密钥。
- 消除Keycloak数据库密码硬编码：MySQL首次初始化脚本从`KEYCLOAK_DB_PASSWORD`创建或更新数据库用户。
- 增加中文生产部署、运维故障处置、8至10分钟演示脚本和诚实简历表述文档。

### 已验证

- Contracts、API和Web TypeScript类型检查通过。
- API测试通过：16个测试文件，共46个测试。
- Contracts和NestJS API生产编译通过。
- Next.js 16生产构建完整通过，生成员工端、管理端、认证、会话、知识管理与Agent流式BFF路由，并确认standalone入口存在。
- 合成评测冒烟读取20个案例并通过质量门禁；报告继续明确声明不能作为模型性能数据。
- 仓库安全扫描通过，共检查146个Git已跟踪/未忽略文件。
- 本地基础Compose和生产覆盖层Compose均通过`config --quiet`静态校验。

### 仍需真实环境验收

- Docker镜像尚未实际构建，MySQL初始化Shell、四个迁移、Keycloak Realm导入、MinIO和SAG容器尚未真实启动。
- Keycloak PKCE、多企业身份隔离、SAG索引、Embedding、DeepSeek回答和LIVE评测仍需Docker/WSL恢复及本地密钥配置。
- 可用性、P95延迟、并发、Token和成本没有真实基准数据；不得把运维手册中的目标值写成已达成指标。

### 阶段结论

8周个人项目的计划内研发阶段已完成。后续不再需要新增一轮功能阶段；剩余的是一次真实集成验收、一次小规模压测和最终GitHub截图/演示材料整理。
