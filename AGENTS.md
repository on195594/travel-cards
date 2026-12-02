# Travel Cards 工作约定

仅操作本项目仓库，不顺带修改外部宿主配置、Wiki 或其他项目。[SPEC.md](./SPEC.md) 定义产品和安全契约；[README.md](./README.md) 记录实际运行状态；[PRODUCT.md](./PRODUCT.md) 记录产品定位。已批准但未实施的方案不是线上能力。公开页面沿用 [现有视觉系统](./docs/frontend.md)。

## 长任务：一次授权，连续实施

- 用户要求**实施**某个目标后，可自主拆解并连续完成仓库内的代码、直接受影响的调用方、测试、依赖锁文件和文档；可安装方案明确需要的依赖、构建本地候选镜像、使用隔离测试库、修复回归并复测。完成一个阶段不必等用户说“继续”。审查、诊断保持只读；文档任务不隐含实施授权。
- 先读通相关流程，检查 `git status` 和已有改动。保留用户工作；可删除本次批准替换且已迁走调用方的旧实现，不因长任务顺带清理其他代码。允许在本地试错，失败后按证据改方案；同一失败无新线索时停止重跑，报告阻塞和需要的决定。
- 主要多阶段任务使用 Antigravity 原生任务清单与会话 artifact 检查点跟踪进度，不向仓库工作树写入检查点文件。
- **何时停下来问：** 需要扩大范围、改变未获批准的外部契约、覆盖他人工作，或涉及生产、凭证、不可逆数据操作、外发项目材料或付费服务。提交、push、部署按 README 分别授权；可在任务开始一次明确各项范围（例如“允许本地分段提交，不 push、不部署”），已获准的动作不重复请示。仅授权编码不等于授权 Git 发布或真实 Gemini/R2 调用。

## MCP 运行约束

- 正式 `/mcp` 使用官方 `@modelcontextprotocol/server@2.4.0`（仅支持 `2026-07-28`，无旧握手兼容或回退开关），七个工具统一原生注册；独立探针 `/api/mcp-probe` 保持独立。旧 Gemini 双端验收不代表新接口已验收。
- SDK 负责协议，应用负责授权与副作用。保留读 body 前的 Origin/OAuth 检查、2 MiB 有界读取、逐请求 resource/scopes/撤销校验、OAuth 挑战及 CORS、持久限流和 `Retry-After`、revision 冲突保护与审计。隐藏工具不等于鉴权。

## 产品与安全底线

- 优先使用 Next.js、Web API、MongoDB 和已有能力。旅行卡片是攻略的公开展示，不另建 Card 集合。不新增收藏、点赞、多用户发布、地图规划、支付或通知，除非 SPEC 另行批准。应用内 Gemini 使用服务端调用，不引入 Agent 框架。
- 应用内 Gemini 只生成待采纳草稿、建议或问答，不自行写库、发布或删除。受限外部 AI 可按实际 scopes 创建、修改、发布；不可删除、撤回或管理配置。图片与附件分别要求 `image.upload`、`attachment.upload`；直接关联攻略还需 `guide.update` 和 `expectedRevision`。管理员等价 API Token 不得用作 AI 凭证。
- 所有外部输入在服务端校验；管理写入逐项校验身份和能力，结构化富文本／Markdown 输出防 XSS。Gemini、Auth.js、API Token、R2 凭证仅从环境变量读取，不入仓库、浏览器 bundle、日志或模型提示词。

## 验证与交付

- 纯文档改动检查差异与链接；仅改测试时跑对应测试，不构建、不部署。代码改动跑 `npm test`、`npm run lint`；涉及 AI、鉴权或上传时加最小集成测试，使用隔离 MongoDB 或 fake transport，不声称真实客户端已通过。依赖、构建或容器改动另跑 `npm run build`、`docker compose config`。
- 改动 MCP、OAuth 或容器配置时跑 `npm run verify` 和针对候选镜像的 `npm run test:oauth`；`verify` 已覆盖的检查不重复跑，测试输入改变才重验相应结果。不另设性能基线，真实 Gemini 可用性按实际结果记录。
- 获授权且目标提交已通过门禁时，执行一次 `npm run deploy -- <commit> --skip-tests`；以脚本健康检查为准，另加至多一次公网请求。需人工回退时按授权恢复上一正常镜像，不重放写请求。不新增发布记录、来源清单或审查原文文件；README 的生产版本行覆盖更新，不追加历史。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
