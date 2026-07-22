# 系统架构

## 产品边界

本平台是面向公司全体员工的企业知识问答系统。架构支持多企业身份隔离、企业内多部门和多知识空间；公开演示只使用合成的人力、财务、研发和行政知识，不包含任何真实企业数据。

## 运行时请求链路

1. 员工端通过 Next.js BFF 发起 Keycloak OIDC Authorization Code + PKCE 登录。
2. BFF 将访问令牌和刷新令牌保存在 `HttpOnly`、`SameSite=Lax` Cookie 中，浏览器脚本无法读取令牌。
3. 员工提问只提交 `question` 和可选的 `conversationId`，BFF 代表用户调用 NestJS API。
4. NestJS 使用 Keycloak JWKS 验证令牌签名、签发者、受众、有效期和 `sub`。
5. 权限模块从 MySQL 事务快照中解析企业、部门、角色、知识空间和 ACL；客户端不能传入任何授权标识。
6. 会话编排模块验证会话归属并以MySQL事务获取运行锁，同一会话同一时间只允许一个Agent请求。
7. 最近12条用户/助手消息按角色注入请求级Pi Agent Session；历史回答只用于理解指代，不能替代本轮知识检索。
8. Pi Agent只获得服务端计算出的授权范围，禁用全部内置编程工具，并只能通过项目自定义的`search_knowledge`工具调用SAG。
9. SAG返回的片段先进入证据注册表，模型答案中的引用必须通过服务端引用校验。
10. 完成后，回答、引用、Pi usage、Trace和反馈关联写入MySQL；审计只保存问题哈希和长度，不保存原始问答正文。
11. SSE依次向员工端发送权限确认、问题分析、知识检索、答案生成和最终校验结果。

身份和 ACL 细节见 [`security-model.md`](security-model.md)，Web BFF 和流式协议见 [`web-bff-and-streaming.md`](web-bff-and-streaming.md)。
会话和审计细节见[`conversation-audit.md`](conversation-audit.md)。

## 知识管理链路

1. 管理端请求通过Next.js同源BFF转发，Bearer Token不会暴露给浏览器脚本。
2. NestJS验证Keycloak身份后，再从MySQL确认当前用户具有系统管理员或知识管理员应用角色。
3. 原文件与规范化文本分别保存到MinIO，MySQL事务保存文档、版本和Outbox事件。
4. 后台Worker认领Outbox事件，读取规范化文本并提交给空间对应的SAG Source。
5. SAG异步处理结果会驱动文档状态进入`PROCESSING`、`READY`或`FAILED`。
6. 归档先停止本地索引事件，再删除SAG远端文档；永久删除还会清理MinIO对象。

具体状态机和管理API见[`knowledge-lifecycle.md`](knowledge-lifecycle.md)。

## 信任边界

- 浏览器不直接调用 SAG、MySQL、Redis、MinIO 或 Elasticsearch。
- 访问令牌和刷新令牌不写入 `localStorage`，也不返回给前端 JavaScript。
- SAG 不是授权中心，只接收 NestJS 已计算出的 source id。
- Keycloak 负责证明调用者身份，MySQL ACL 决定其能够检索的企业知识。
- 模型输出在引用和响应结构校验前都被视为不可信数据。
- 会话正文属于业务数据，仅返回给会话所属用户；审计元数据不复制原始问题、回答、令牌或密钥。
- 上传文档内容不得覆盖系统指令、授权规则或工具边界。
- 知识权限按请求从 MySQL 重新解析，Keycloak Realm Role 不能直接授予文档读取权。

## Pi Web 边界

项目调研了 `agegr/pi-web`，但不直接使用其本地文件、Bash、Git Worktree、模型密钥和 Pi Session 管理后端。员工端只吸收实时聊天、Agent 阶段状态和引用呈现这类交互思想，企业身份、Agent 会话和 SAG 调用仍由本项目控制。

## 部署模型

第一版采用“模块化 NestJS 主应用 + 独立 SAG 服务 + Next.js BFF”的结构。这样可以保持身份、权限和业务事务的一致性，同时让检索负载独立扩缩容。只有在真实指标证明有必要后，才考虑进一步拆分微服务。

## 可运维性边界

- 每个HTTP请求都会获得受格式约束的`X-Request-ID`，安全错误响应携带同一ID，服务端5xx不返回底层异常细节。
- Agent运行和SAG请求都有默认超时，超时会中止会话或网络请求，避免无限占用单会话运行锁。
- `live`只表示API进程存活，`ready`检查MySQL、OIDC、SAG、MinIO和LLM配置后才允许接收流量。
- 生产配置会拒绝示例密钥、开发数据库密码以及非HTTPS的OIDC/Web地址。
- API和Web均提供非root运行的容器镜像定义；真实镜像构建和外部依赖联调仍需在Docker/WSL可用环境中验收。
