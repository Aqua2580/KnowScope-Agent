# Web BFF 与流式问答

## 本阶段目标

把员工端从静态产品原型推进为可接入真实企业身份和 Agent API 的问答界面，同时确保浏览器不能绕过 NestJS 权限控制面直接访问 SAG。

## 登录方式

员工端使用 Keycloak Authorization Code + PKCE：

1. `GET /api/auth/login` 生成随机 `state` 和 PKCE verifier。
2. 临时认证参数只保存在短期 `HttpOnly` Cookie 中。
3. `GET /api/auth/callback` 校验 `state`，使用 code 和 verifier 换取令牌。
4. BFF 使用 Keycloak JWKS 验证访问令牌的 RS256 签名、`iss`、`aud`、有效期和 `sub`。
5. 访问令牌和刷新令牌分别保存在 `HttpOnly` Cookie，前端组件只能读取脱敏后的登录状态。
6. BFF 在访问令牌过期时使用刷新令牌换取新令牌；刷新失败后清除本地认证状态。

当前没有使用 `localStorage`、前端环境变量或页面 JSON 暴露 Bearer Token。

## 流式问答协议

员工端调用同源 BFF：

```text
POST /api/agent/query/stream
Content-Type: application/json

{"question":"公司的差旅住宿标准是什么？"}
```

BFF 把请求代理到受 Keycloak Bearer Token 保护的 NestJS 接口。API 返回 `text/event-stream`，事件类型包括：

| 事件 | 作用 |
| --- | --- |
| `status` | 展示 `authorizing`、`planning`、`retrieving`、`generating` 阶段 |
| `text_delta` | 增量展示 Pi Agent 生成内容 |
| `completed` | 返回引用校验后的最终答案、引用和 trace 摘要 |
| `error` | 返回经过脱敏的错误码与用户提示 |

如果执行失败，员工端会清除未完成的流式草稿，避免把未经最终引用校验的内容保留为正式答案。

## 与 Pi Web 的关系

本阶段没有复制或依赖 Pi Web 源码。采用的是相似的实时聊天体验，但去掉了企业员工不需要的编程 Agent 能力：

- 不开放 Bash、文件读取、文件修改或 Git Worktree。
- 不让员工配置模型 API Key、Skills 或 Extensions。
- 不让 Web 层创建绕过 NestJS 的 Pi Session。
- 不让客户端提交 organization、department、role、space 或 source id。

如果后续复用 Pi Web 的具体组件，必须单独记录来源、保留 MIT 许可声明，并继续遵守上述边界。

## 当前验收状态

- TypeScript 类型检查通过。
- API 测试 `20/20` 通过，其中包含 SSE 事件顺序和最终响应测试。
- Next.js 生产构建通过，认证与 Agent BFF Route 均为动态服务端路由。
- Keycloak、MySQL、SAG 和 DeepSeek 的真实端到端联调仍受本机 Docker Desktop/WSL 状态和本地密钥配置限制。
