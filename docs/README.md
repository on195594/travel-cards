# 项目目录与文档导航

## 文档

| 文件 | 用途 |
| --- | --- |
| [../README.md](../README.md) | 当前状态、运行、部署、验证入口 |
| [../SPEC.md](../SPEC.md) | 产品行为、数据结构与权限的权威契约 |
| [../PRODUCT.md](../PRODUCT.md) | 产品定位与原则 |
| [../AGENTS.md](../AGENTS.md) | 实施与验证约束 |
| [frontend.md](./frontend.md) | 视觉系统与 UI 约定 |
| [backup-restore.md](./backup-restore.md) | 共享 MongoDB 的边界与恢复 |
| [roadmaps/ai-client-integration.md](./roadmaps/ai-client-integration.md) | 外部 AI 接入的验收状态与 Gemini 约束 |
| [roadmaps/adaptive-ui.md](./roadmaps/adaptive-ui.md) | 自适应界面方案：候选审核、阅读视图、分阶段验收与回退 |

## 源码和运行目录

| 路径 | 职责 |
| --- | --- |
| `src/app/` | 页面与 Route Handlers；`/api/*` 为 REST，`/mcp` 为正式 MCP 入口 |
| `src/components/` | 公开卡片、搜索、攻略编辑器等共享 UI |
| `src/lib/guides/` | schema / repository / service / navigation |
| `src/lib/mcp/` | 工具注册（`guide-tools.ts`）、OAuth 客户端、授权码及令牌（`/mcp` 协议由官方 SDK 承担） |
| `src/lib/ai/`、`src/lib/storage/` | Gemini 候选助手；图片与附件上传、下载、响应式 WebP |
| `tests/`、`scripts/` | 测试、隔离 MongoDB、HTTP smoke、发布与运维脚本 |
| `public/` | 静态资源；无 import 引用不代表可删（如 `travel-hero.webp` 仍有外部访问） |
| `tmp/`、`backups/` | 忽略的短期工作区与本地恢复材料 |
| `.env.local` | 本地凭证；不提交 |
