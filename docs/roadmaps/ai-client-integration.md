# 外部 AI / MCP 接入路线图

更新：2026-12-02。产品与权限契约以 [SPEC 3.3](../../SPEC.md#33-外部-ai-客户端历史版本已上线并完成双端验收新协议见-333) 为准，部署状态见 [README](../../README.md#当前状态)。本文件不授权部署、凭证变更或真实服务调用。

## 真实客户端验收

- 2026-10-12 用户确认旧协议下 Gemini 网页／手机双端验收完成（依据为用户结论，未覆盖图片上传、冲突、撤销等专项）。
- 正式 `/mcp` 已切换官方 `@modelcontextprotocol/server` 并仅支持 `2026-07-28` 现代协议；需在 Gemini 网页／手机端复验授权、读取、修改、发布、图片／附件、409 与撤销（仅支持旧握手的客户端将被拒绝，按实际结果记录）。
- `restricted-ai` 有效权限为角色上界与实际 scopes 的交集；缺少 scopes 默认拒绝，非敏感配置后台尚未实现。

## Gemini 官方能力与约束

官方依据：[Connect & manage custom apps for Gemini Apps](https://support.google.com/gemini/answer/17209137?co=GENIE.Platform%3DDesktop&hl=en)。最近核实的原文说明：

1. 网页添加 MCP server URL，连接后可在网页和手机 App 使用；添加操作只在网页端。
2. 当时要求美国地区、18 岁以上、个人 Google 账号、开启 Keep Activity；仅支持英文，不支持工作/学校账号。
3. 原始 HTML 的连接步骤明确：不支持 Dynamic Client Registration（DCR）时才需展开高级选项填写客户端凭证。
4. MCP 必须符合标准；Gemini 要求手动确认写操作。应用的直接发布能力不得绕过该确认。
5. Gemini 可能把对话及其他上下文传给第三方应用，管理员应理解并监督其访问范围。

按官方原文和 [MCP Authorization 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) 维护接入；不得用 Gemini API/CLI 或 Enterprise 文档代替 Gemini Apps 的验收契约。地区及功能限制在真实验收时需重新核实。

## 历史

DCR 增量、本地 OAuth 闭环、首次上线、`/api/mcp` → `/mcp` 路由迁移与官方 SDK 切换等阶段记录见 `git log -- docs/roadmaps/ai-client-integration.md`。
