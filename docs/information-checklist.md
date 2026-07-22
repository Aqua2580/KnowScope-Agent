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
- 本地 MySQL、Keycloak、MinIO 密码仅用于开发环境。

本阶段新增的 OIDC/JWKS 和 MySQL ACL 不需要额外 API Key。Keycloak Realm 已包含 API Audience Mapper；只有改域名或 Realm 名称时才修改 `OIDC_ISSUER`。

当前 SAG 配置会从模型自动识别向量维度，因此不需要填写维度；如果后续供应商强制要求，再把维度作为显式部署参数加入。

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
| 项目中文名 | 企业知识助手 | 希望展示的项目名 |
| 虚构公司名 | Nova Technology Demo Company | 可保留或换成其他虚构名称 |
| 部门名称 | 人力、财务、研发、行政 | 是否调整这四个演示部门 |
| 简历目标岗位 | AI Agent 开发 | 更具体的岗位名称或 JD 关键词 |
| GitHub 仓库地址 | 尚未创建 | 建仓后给公开仓库 URL |
| 部署方式 | 本机演示 | 是否需要公网演示域名 |

## 上线前才必填

这些现在不用给我，进入部署阶段再配置：生产 MySQL 密码、Keycloak 管理员密码、MinIO 密钥、HTTPS 域名、反向代理、备份位置和告警接收渠道。
