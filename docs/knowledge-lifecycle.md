# 知识管理与文档生命周期

## 本阶段目标

把静态知识管理页面升级为真实的企业知识资产控制台，并保证企业身份、MySQL权限、MinIO对象、SAG索引和本地文档状态之间有明确的一致性边界。

## 管理权限

所有管理接口都必须先通过Keycloak Bearer Token验证，但不会仅凭Token中的Realm Role授权。

服务端使用已验证的`sub`再次查询MySQL，只有当前企业内处于启用状态并拥有以下应用角色之一的用户才能操作：

- `system_admin`
- `knowledge_admin`

因此，即使Token里伪造或残留了管理员角色，只要MySQL应用角色已经撤销，管理请求仍会被拒绝。

## 知识空间生命周期

1. 管理员创建知识空间，MySQL先保存本地元数据。
2. 服务端调用SAG创建独立Source。
3. 创建成功后保存`sag_source_id`；失败时保留本地空间并记录可重试状态。
4. 管理员可以修改名称、说明、所属部门、可见性和启用状态。
5. 每次空间或ACL变更都会递增`acl_version`。
6. 归档空间不会进入员工问答的检索前授权范围。

SAG不可用不会导致已经填写的空间资料丢失，也不会生成一个看似成功但无法检索的空间。

## 文档上传链路

当前阶段支持最大10MB的UTF-8文本类文件：

- `.txt`
- `.md`、`.markdown`
- `.csv`
- `.json`

PDF和DOCX会明确返回不支持，不会把二进制内容误当成文本发送给SAG。后续阶段将增加专用解析器。

一次上传会形成以下记录：

```text
原始文件
  └─ MinIO: organization/space/document/version/original/filename

规范化文本
  └─ MinIO: organization/space/document/version/normalized/content.md

MySQL
  ├─ documents
  ├─ document_versions
  └─ outbox_events(DOCUMENT_UPSERT)

Outbox Worker
  └─ SAG ingest → 状态轮询 → READY/FAILED
```

先保存对象，再在一个MySQL事务里创建文档、版本和Outbox事件。如果数据库事务失败，服务会补偿删除刚上传的对象。

## SAG同步和竞态处理

- Worker只认领`PENDING`且已配置SAG Source的事件。
- 同一版本使用确定性远端文件名，服务崩溃后可以识别已经被SAG接收的文档，避免重复索引。
- SAG仍在处理时，Outbox会延迟5秒再次轮询。
- 临时网络错误最多自动尝试3次，并使用指数退避。
- SAG明确返回失败后，文档和版本同时进入`FAILED`。
- 管理员可以从失败或归档状态重新索引。
- 如果管理员在上传过程中归档文档，Worker在发现本地状态已改变后会删除刚创建的远端SAG文档，避免孤立索引继续被检索。

## 归档与删除

归档操作先关闭本地Outbox事件并把文档移出可检索状态，再删除SAG远端文档。原始文件和规范化文本仍然保留，以便后续重新索引。

永久删除会：

1. 先归档并停止索引事件。
2. 删除SAG远端文档。
3. 删除MinIO中的原文件和规范化文本。
4. 在MySQL中软删除文档元数据，保留审计所需的生命周期痕迹。

如果外部删除失败，文档保持归档状态，可以再次执行删除，不会重新进入员工检索范围。

## 管理API

所有路径都位于`/api/v1/admin/knowledge`：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `GET` | `/overview` | 企业知识空间、指标、部门和角色选项 |
| `POST` | `/spaces` | 创建空间并尝试配置SAG Source |
| `PATCH` | `/spaces/{id}` | 更新空间资料、可见性或状态 |
| `POST` | `/spaces/{id}/provision` | 重试SAG Source配置 |
| `GET` | `/spaces/{id}/documents` | 查询空间文档及索引状态 |
| `POST` | `/spaces/{id}/documents` | 上传文档并创建Outbox事件 |
| `GET` | `/spaces/{id}/acl` | 查询空间ACL |
| `PUT` | `/spaces/{id}/acl` | 原子替换ACL并递增版本 |
| `POST` | `/documents/{id}/retry` | 重新索引失败或归档文档 |
| `POST` | `/documents/{id}/archive` | 停止检索并删除SAG索引 |
| `DELETE` | `/documents/{id}` | 永久删除对象并软删除元数据 |

浏览器不会直接调用这些接口，而是通过Next.js同源BFF `/api/admin/knowledge/*`代理，访问令牌仍然保存在`HttpOnly` Cookie中。

## 当前验收边界

已通过类型检查、单元测试、生产构建、Compose配置检查和管理端桌面/移动结构验收。由于本机Docker/WSL暂时忽略，本阶段没有宣称以下真实集成已经完成：

- MySQL执行`000003_knowledge_lifecycle.sql`
- MinIO真实上传和补偿删除
- SAG Source创建、索引轮询和远端删除
- Keycloak知识管理员真实登录后的完整浏览器流程
