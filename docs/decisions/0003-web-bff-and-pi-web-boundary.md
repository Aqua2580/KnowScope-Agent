# ADR 0003：Web BFF 与 Pi Web 使用边界

- 状态：已接受
- 日期：2026-07-22

## 决策

员工问答端继续由本项目使用 Next.js 自研，并通过服务端 BFF 完成 Keycloak PKCE 登录、令牌保管和 Agent API 代理。参考 Pi Web 的流式消息、Agent 阶段和工具状态交互，但不直接采用其面向 Coding Agent 的服务端和本地工作区能力。

## 原因

Pi Web 的默认边界是本地编程 Agent，包括文件系统、终端、模型设置、Skills、Extensions 和 Pi Session 管理。企业问答必须确保身份验证、MySQL ACL、SAG source 范围和引用校验都经过 NestJS 控制面，两者的默认信任模型不同。

## 结果

- 浏览器令牌只存在于 `HttpOnly` Cookie，不暴露给客户端脚本。
- 员工端只能调用同源 BFF，不能直接访问 SAG。
- Pi Agent 继续禁用内置 Coding Tools，只注册 `search_knowledge`。
- 可以独立演进员工产品体验，不受 Pi Web 本地项目和会话格式约束。
- 后续若复用具体 Pi Web 源码，需要执行许可证归属检查和版本兼容测试。
