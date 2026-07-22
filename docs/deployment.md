# 生产部署说明

本文描述KnowScope Agent的容器化部署基线。它是可复现的部署样例，不等同于已经在真实生产环境运行。

## 拓扑

```mermaid
flowchart LR
  U["员工浏览器"] --> P["HTTPS反向代理"]
  P --> W["Next.js Web/BFF"]
  W --> A["NestJS API + Pi Agent"]
  A --> K["Keycloak/OIDC"]
  A --> M["MySQL"]
  A --> O["MinIO"]
  A --> S["SAG检索服务"]
  A --> D["DeepSeek"]
  S --> E["Embedding服务"]
```

- Web是浏览器唯一入口，负责OIDC PKCE、`HttpOnly` Cookie和同源API代理。
- API负责身份验签、ACL、会话事务、Agent编排、引用校验与审计。
- SAG仅作为检索内核，不能自行决定用户权限。
- MySQL、MinIO、SAG不应直接暴露到公网。

## 镜像与Compose文件

- `Dockerfile.api`：构建Contracts和NestJS API，以非root用户运行，并提供进程存活检查。
- `Dockerfile.web`：构建Next.js standalone产物，以非root用户运行。
- `compose.yaml`：本地基础设施。
- `compose.production.yaml`：API/Web生产覆盖层，必须与基础文件一起使用。

准备一个不提交到Git的`.env.production`。生产环境至少填写：

```dotenv
MYSQL_ROOT_PASSWORD=<随机值>
MYSQL_PASSWORD=<随机值>
KEYCLOAK_DB_PASSWORD=<独立随机值>
DATABASE_URL=mysql://enterprise_qa:<随机值>@mysql:3306/enterprise_qa
KEYCLOAK_ADMIN_PASSWORD=<随机值>
S3_ACCESS_KEY=<随机值>
S3_SECRET_KEY=<随机值>
SAG_SECRET_KEY=<至少32字节随机值>
SAG_API_TOKEN=<SAG服务身份JWT>
LLM_API_KEY=<DeepSeek API Key>
EMBEDDING_BASE_URL=<Embedding /v1地址>
EMBEDDING_API_KEY=<Embedding Key>
EMBEDDING_MODEL=<准确模型ID>
OIDC_ISSUER=https://identity.example.com/realms/enterprise-qa
WEB_APP_URL=https://knowledge.example.com
```

不要把真实值写进Compose、README、Issue、截图或聊天记录。

## 启动与验收

```bash
docker compose --env-file .env.production \
  -f compose.yaml -f compose.production.yaml config --quiet

docker compose --env-file .env.production \
  -f compose.yaml -f compose.production.yaml up -d --build
```

部署后依次验证：

```bash
curl -fsS http://127.0.0.1:4000/api/v1/health/live
curl -fsS http://127.0.0.1:4000/api/v1/health/ready
curl -I http://127.0.0.1:3000
```

`live`只判断API进程存活；`ready`检查MySQL、OIDC发现地址、SAG、MinIO以及LLM配置。Redis当前不在应用热路径中，因此不虚构为就绪依赖。

## 上线约束

1. 使用Nginx、Caddy或云负载均衡终止TLS，只公开Web域名；如需暴露API文档，应增加管理网络或认证限制。
2. `OIDC_ISSUER`必须是浏览器和容器都能解析的同一个HTTPS地址，且与Token的`iss`完全一致。
3. 禁止生产环境使用示例密码或`replace-*`占位值；API启动时会主动拒绝。
4. MinIO、MySQL、SAG只加入内部网络；Compose中的宿主机端口仅用于单机演示。
5. 镜像使用不可变版本或digest，数据库迁移在备份后执行。
6. 先在预发布环境完成Keycloak登录、ACL隔离、文档索引、DeepSeek回答和20例LIVE评测，再决定上线。

MySQL首次初始化会由`000000_keycloak_user.sh`读取`KEYCLOAK_DB_PASSWORD`创建Keycloak数据库用户。更改已有数据卷的环境变量不会自动轮换数据库内密码，必须按运维手册执行显式轮换。

## 当前验证边界

仓库已具备Dockerfile、Compose覆盖层、配置校验和健康检查。由于当前Windows环境的Docker/WSL限制，镜像构建、容器启动、迁移执行和真实外部服务联调仍属于待验收项，不能在简历中写成“已生产部署”。
