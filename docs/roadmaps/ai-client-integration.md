# 外部 AI / MCP 接入路线图

权限契约见 [SPEC 3.3](../../SPEC.md#33-外部-ai-客户端oauth--mcp)，部署状态见 [README](../../README.md#当前状态)。

## 验收状态

- 2026-10-12：用户确认，旧协议下 Gemini 网页与手机端都能用。这次没有单独测图片上传、409 冲突和撤销。
- 2026-12-04：迁到官方 SDK 时设成只收 `2026-07-28`，Gemini 仍发 2025 版 `initialize`，自 11-26 起全部被 400 拒绝；已改为无状态兼容旧协议。
- 待做：在 Gemini 网页和手机端复验授权、读取、修改、发布、图片与附件上传、409 和撤销。验收必须在 Gemini Apps 上做，不能用 Gemini API 或 CLI 代替。

## Gemini Apps 约束

依据：[Connect & manage custom apps for Gemini Apps](https://support.google.com/gemini/answer/17209137?co=GENIE.Platform%3DDesktop&hl=en)、[MCP Authorization 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)。地区和功能限制可能变化，验收时重新核实。

1. MCP server URL 只能在网页端添加，连上后网页和手机 App 都能用。
2. 上次核实时的使用条件：美国地区、年满 18 岁、个人 Google 账号、开启 Keep Activity，只支持英文；不支持工作或学校账号。
3. 支持 DCR；只有服务端不支持 DCR 时，才需要在高级选项里手填客户端凭证。
4. Gemini 会让用户手动确认写操作；应用的直接发布能力不绕过这一步。
5. Gemini 可能把对话等上下文传给第三方应用。
