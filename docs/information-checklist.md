# 你需要填写的信息

不要把任何 API Key、密码或 JWT 发到聊天里。只写进仓库根目录的本地 `.env`；该文件已被 `.gitignore` 排除。

## 第一次联调前必填

先复制 `.env.example` 为 `.env`，填写以下值：

| 变量 | 填什么 | 是否秘密 | 用途 |
| --- | --- | --- | --- |
| `LLM_API_KEY` | 你的 DeepSeek API Key | 是 | Pi Agent 回答；同时供 SAG 做事件/实体抽取 |
| `SAG_SECRET_KEY` | 至少 32 字节的随机字符串，建议 64 位十六进制 | 是 | SAG JWT 签名 |
| `EMBEDDING_BASE_URL` | OpenAI-compatible Embedding 接口的 `/v1` 地址 | 否 | SAG 文档向量化 |
| `EMBEDDING_API_KEY` | 上述 Embedding 服务的 Key | 是 | SAG 文档向量化 |
| `EMBEDDING_MODEL` | 服务商给出的准确模型 id | 否 | SAG 文档向量化 |

以下已有默认值，当前无需改：

- `LLM_PROVIDER=deepseek`
- `LLM_MODEL=deepseek-v4-flash`
- `SAG_LLM_BASE_URL=https://api.deepseek.com/v1`
- `OIDC_ISSUER=http://localhost:8080/realms/enterprise-qa`
- `OIDC_AUDIENCE=enterprise-qa-api`
- `OIDC_CLIENT_ID=enterprise-qa-web`
- `WEB_APP_URL=http://localhost:3000`
- `API_BASE_URL=http://localhost:4000`
- 本地 MySQL、Keycloak、MinIO 密码仅用于开发环境。

本阶段新增的 Web BFF 不需要新的秘密。Next.js 构建会读取仓库根目录的本地 `.env`，无需把 Keycloak Token 写入前端环境变量，也不要创建 `NEXT_PUBLIC_*_TOKEN`。

知识管理阶段同样不需要新增外部账号。本地MinIO默认使用已有的`S3_ACCESS_KEY`、`S3_SECRET_KEY`和`S3_BUCKET`；`KNOWLEDGE_SYNC_WORKER_ENABLED=true`、`KNOWLEDGE_SYNC_INTERVAL_MS=5000`已有开发默认值。进入生产部署时再替换MinIO密钥和Worker并发策略。

本阶段新增的 OIDC/JWKS 和 MySQL ACL 不需要额外 API Key。Keycloak Realm 已包含 API Audience Mapper；只有改域名或 Realm 名称时才修改 `OIDC_ISSUER`。

当前 SAG 配置会从模型自动识别向量维度，因此不需要填写维度；如果后续供应商强制要求，再把维度作为显式部署参数加入。

## 真实评测前临时填写

这组变量只在运行真实评测命令的终端会话中设置，不要写入仓库，也不要发到聊天里：

| 变量 | 内容 | 用途 |
| --- | --- | --- |
| `EVAL_ADMIN_TOKEN` | 知识管理员短期Access Token | 配置SAG Source并上传6份合成文档 |
| `EVAL_TOKEN_AUDITOR` | 仅公共知识身份的短期Token | 公共问答与越权拒答测试 |
| `EVAL_TOKEN_HR` | 人力员工短期Token | 人力空间测试 |
| `EVAL_TOKEN_FINANCE` | 财务员工短期Token | 财务空间测试 |
| `EVAL_TOKEN_ENGINEERING` | 研发员工短期Token | 研发空间测试 |
| `EVAL_TOKEN_ADMINISTRATION` | 行政员工短期Token | 行政空间测试 |

可选设置`EVAL_API_BASE_URL`，默认`http://localhost:4000`。这些不是长期服务密钥，评测完成后关闭终端即可清除。

## SAG 启动后一次性填写

SAG 是本地单用户检索服务。容器健康后，为它创建一个仅供后端使用的服务身份：

1. 准备一个非真实企业邮箱，例如 `sag-service@nova-demo.local`。
2. 准备一个至少 8 位的独立随机密码。
3. 调用 `POST http://localhost:8000/api/v1/auth/register`，请求体为：

```json
{
  "email": "sag-service@nova-demo.local",
  "password": "请替换为本地随机密码",
  "name": "Enterprise QA Service"
}
```

4. 把返回的 `access_token` 写入 `.env` 的 `SAG_API_TOKEN`。
5. 注册密码只用于恢复身份，不要提交到仓库，也不需要发给我。

## 在简历 Demo 定稿前告诉我即可（非秘密）

| 信息 | 当前占位 | 你需要给我的内容 |
| --- | --- | --- |
| 项目名称 | KnowScope Agent（知域智能体） | 已确认，无需再填写 |
| 虚构公司名 | Nova Technology Demo Company | 可保留或换成其他虚构名称 |
| 部门名称 | 人力、财务、研发、行政 | 当前评测已覆盖四个部门；需要改名时再告诉我 |
| 简历目标岗位 | AI Agent 开发 | 更具体的岗位名称或 JD 关键词 |
| GitHub 仓库地址 | 尚未创建 | 建仓后给公开仓库 URL |
| 部署方式 | 本机演示 | 是否需要公网演示域名 |

## 真实部署验收前必填

这些值目前仍不需要发给我，只在部署环境中填写：

| 类别 | 需要准备的内容 |
| --- | --- |
| 域名与TLS | Web HTTPS域名、OIDC HTTPS issuer、证书与反向代理方案 |
| 数据库 | 生产MySQL连接串、独立强密码、备份位置、保留周期和恢复负责人 |
| 身份 | Keycloak管理员密码、回调地址、演示用户与生产用户隔离方案 |
| 存储 | MinIO访问密钥、Bucket、版本化或复制策略 |
| AI服务 | DeepSeek Key、Embedding地址/模型/Key、预算和限流策略 |
| SAG | 服务签名密钥、后端服务身份JWT、数据卷和重建方案 |
| 运维 | 告警接收渠道、日志平台、负责人、维护窗口和回滚镜像 |

生产启动还会读取`API_HOST`、`AGENT_RUN_TIMEOUT_MS`、`SAG_REQUEST_TIMEOUT_MS`和`HEALTHCHECK_TIMEOUT_MS`，`.env.example`已提供安全范围内的默认超时。完整步骤见[`deployment.md`](deployment.md)。
