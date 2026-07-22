# 会话、反馈与审计

## 本阶段目标

将员工端从“刷新即丢失的临时聊天”升级为可审计的企业会话：支持历史会话、真实多轮上下文、单会话运行互斥、回答反馈、Pi Agent用量统计和敏感审计脱敏。

## 请求链路

1. Keycloak身份通过JWKS验签后，授权模块从MySQL得到`organizationId`、`userId`和当前知识范围。
2. 会话编排器在MySQL事务中验证会话属于当前企业和员工；新问题会先持久化为`USER`消息。
3. `conversations.active_run_id`充当数据库运行锁，同一会话只允许一个运行中的Agent。超过5分钟的锁会被标记为`STALE_RUN_RECOVERED`并自动释放。
4. 最近12条`USER`/`ASSISTANT`消息按原角色注入Pi Agent；系统提示词明确要求历史回答不能作为企业事实证据。
5. 当前轮仍必须使用服务端授权范围调用`search_knowledge`，SAG证据通过引用校验后才能形成最终回答。
6. 成功时，助手消息、引用、Trace、实际Pi usage和耗时在一个事务中落库并释放运行锁；失败时记录失败码并释放运行锁。

## 数据模型

- `conversations`：会话所有权、状态、运行锁和更新时间。
- `messages`：用户/助手正文、引用JSON和对应`agent_trace_id`。
- `agent_runs`：模型、工具次数、检索次数、耗时、Token、成本和运行状态。
- `message_feedback`：每个用户对每条助手消息最多一条赞/踩记录，可重复更新。
- `audit_logs`：开始、完成、失败和反馈操作的安全审计元数据。

数据库变更位于`database/migrations/000004_conversation_observability.sql`。

## API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `POST` | `/api/v1/agent/query` | 非流式提问并持久化 |
| `POST` | `/api/v1/agent/query/stream` | SSE流式提问并持久化 |
| `GET` | `/api/v1/conversations` | 当前员工的会话列表 |
| `GET` | `/api/v1/conversations/:id` | 当前员工的会话消息与Trace |
| `POST` | `/api/v1/conversations/:id/archive` | 归档空闲会话 |
| `PUT` | `/api/v1/conversations/:id/messages/:messageId/feedback` | 保存赞/踩反馈 |

所有接口都从已验证身份解析企业和用户，不接受客户端传入组织、用户、知识空间或Source授权标识。

## 脱敏边界

- 问答正文保存在`messages`，因为它是用户需要恢复的业务数据；只能由同一企业内的会话所有者读取。
- `audit_logs`不保存原始问题或回答，只保存问题长度、SHA-256、证据数量、耗时、Token和结果码。
- 审计写入前递归遮盖`authorization`、`cookie`、`password`、`secret`、`token`、`apiKey`等字段，并替换Bearer和常见API Key形态。
- 失败审计只记录稳定错误码，不记录可能包含上游响应或密钥的异常正文。

## 当前验收边界

已通过会话编排、失败释放、反馈所有权和审计脱敏单元测试；API与Web类型检查通过，Contracts和API生产编译通过。由于用户已要求暂时忽略Docker/真实密钥，MySQL迁移、Keycloak身份切换、DeepSeek实际usage和SAG真实多轮检索仍需在联调阶段补验。
