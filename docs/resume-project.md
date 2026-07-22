# 简历项目表述

## 推荐标题

**KnowScope Agent｜面向企业全员的权限感知知识问答平台（个人项目）**

技术栈：TypeScript、NestJS、Next.js、Pi Agent、DeepSeek、SAG、Keycloak、MySQL、MinIO、Docker Compose。

## 可直接使用的项目描述

- 设计并实现企业级知识问答控制面，基于Keycloak OIDC与MySQL多企业/部门/角色ACL在检索前计算授权范围，显式Deny优先，避免未授权知识空间进入SAG检索链路。
- 基于Pi Agent构建请求级Agent Runtime，仅开放自定义`search_knowledge`工具，接入DeepSeek模型与SAG向量/多路检索；通过证据注册表校验`[E1]`引用，证据不足时执行可审计拒答。
- 实现Next.js BFF与SSE流式交互，Token保存在`HttpOnly` Cookie；完成多轮会话、单会话运行锁、反馈、Token/成本追踪及不保存原始问答的脱敏审计。
- 构建MinIO + MySQL Outbox + SAG异步索引的文档生命周期，支持版本、重试、归档与竞态清理；建立20例完全合成评测集、权限泄漏门禁、仓库密钥扫描和API/Web容器化部署基线。

## 简历中可以量化的已验证事实

- 20个完全合成评测案例、6份合成知识文档。
- 自动化测试数量以当前CI实际输出为准；每次更新后再填写，避免写死过期数字。
- 权限、引用、会话、知识生命周期和评测评分器均有隔离测试。

只有执行真实`eval:seed → eval:collect → eval:score`并保存环境说明后，才可写LIVE评测的准确率、延迟、Token或成本。`smoke-report`的100%不能作为模型性能数据。

## 不要这样写

- “已服务数万员工”“线上可用性99.9%”：没有真实生产证据。
- “模型准确率100%”：当前仅有固定冒烟夹具。
- “微服务架构”：当前是模块化NestJS控制面、独立SAG和Next.js BFF。
- “自主研发向量数据库/大模型”：SAG、DeepSeek均为集成组件。
- “完成生产部署”：容器和真实密钥端到端验收尚未完成。

## 面试表达重点

1. 先讲问题：全员知识问答最大的风险是越权检索、无依据回答和知识更新不一致。
2. 再讲边界：Keycloak证明身份，MySQL决定权限，SAG返回证据，Pi Agent编排，模型不能绕过控制面。
3. 讲一个工程难点：SAG搜索结果不暴露`document_id`，因此把知识空间/SAG Source冻结为最小ACL单元，无法安全处理的文档Deny直接失败关闭。
4. 讲可靠性：Outbox解决数据库与异步索引的一致性，请求ID、就绪检查和超时用于定位与隔离故障。
5. 最后讲验证边界：区分单测、冒烟评测、LIVE评测和真实部署，不把未执行的验收写成成果。

## GitHub发布建议

仓库只保留Nova虚构公司、合成身份与合成知识。提交前运行`pnpm security:scan`，确认`.env`、Token、私钥和LIVE结果未进入Git。README首页放架构、快速启动、截图、评测口径和“已验证/待验证”表，比堆叠模型品牌更能体现Agent工程能力。
