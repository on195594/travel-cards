# Travel Cards 工作约定

只改本仓库，不动外部宿主配置、Wiki 或其他项目。

## 先读哪里

- [SPEC.md](./SPEC.md)：产品与安全契约（权限 §3、安全 §7、非目标 §8）。
- [README.md](./README.md)：运行状态、环境变量、命令与部署。
- [PRODUCT.md](./PRODUCT.md)：产品定位。
- [docs/frontend.md](./docs/frontend.md)：现有视觉系统；界面改动沿用它，不另起样式体系。
- 涉及候选审核或阅读视图时，读[自适应界面方案](./docs/roadmaps/adaptive-ui.md)。SPEC 中标为提案的条款和路线图不代表已上线或已授权实施。

## 工作方式

- 用户要求实施时，一次做完：代码、受影响的调用方、测试、锁文件和文档，阶段之间不必等“继续”。审查、诊断只读；写文档不等于获准实施。
- 开工前看 `git status`，保留他人未提交的改动。本次替换掉的旧实现可以删，无关代码不顺手清理。
- 同一失败没有新线索就停止重跑，报告卡在哪里、需要什么决定。
- 进度记录留在自己的工具里，不写进工作树。

## 先问再做

扩大范围、改动 SPEC 未批准的外部契约、覆盖他人工作，涉及生产、凭证、不可逆数据操作，或真实调用 Gemini/R2 等付费服务。提交、push、部署各需授权；用户可以在开头一次给齐，已获准的动作不再重复请示。

## 实现约定

- 优先用 Next.js、Web API、MongoDB 和已有模块。卡片就是攻略的公开展示，不另建 Card 集合；SPEC 非目标里的功能不做；Gemini 走服务端调用，不引入 Agent 框架。
- 应用内 Gemini 只产出待采纳的草稿、建议或问答，不自行写库、发布或删除。
- 管理写入走 `requireCapability`（`src/auth.ts`）；外部 AI 的权限以 SPEC §3.3 的 scopes 为准。`HERMES_API_TOKEN` 是管理员等价凭证，不交给外部 AI。
- 凭证只从环境变量读取，不进仓库、浏览器 bundle、日志或模型提示词。
- `/mcp` 的协议交给官方 SDK 处理，鉴权、限流、revision 冲突和审计由应用负责；改 SDK 接入时不要把这些丢掉。隐藏工具不等于鉴权。

## 内容与界面的边界

- 从同一份 Guide 或当前草稿派生视图、计数和差异。展示选择放在页面本地，不给攻略加布局树、视图副本或新的持久化集合。
- 模型给内容，程序做比较和计算，组件决定布局与交互。优先用现有 Markdown 和领域组件，不执行模型生成的 HTML、JSX、脚本或样式，不把模型自报链接提升为核验来源。
- 区分请求时草稿、当前本地输入和已保存版本。AI 采纳保护本地输入，不能用保存时的 revision 检查代替。不要为内置助手的审核流程改动外部 AI 的权限路径。

## 不做过度防御

这是单管理员自用服务，复杂度只花在真实边界上：

- 只在系统边界校验：HTTP 请求、OAuth 参数、上传文件、外部 URL、模型输出。模块之间按类型信任，不对自己刚写入或刚校验过的数据再校验一遍，也不在客户端重新解析本站 API 的响应。
- 运行时和库已经保证的事不再包一层：Mongoose 自动重连、`Model.init()` 等待连接，`AbortSignal.timeout` 足够时不用组合信号。
- 不加重试、兜底分支或“结果未知”之类的状态机；revision 409、唯一索引和单次消费已经保证写操作可以安全重试，失败就报错并提示刷新核对。
- 测试覆盖真实行为和安全边界，不为类型系统已经排除的状态写用例。
- 需要保留的护栏：权限与 scope、同源与 CSRF、OAuth 单次消费与 PKCE、SSRF、上传签名与大小、revision 冲突、凭证不外泄，以及共享 MongoDB 的库名检查。

## 验证

按本批实际改动范围选一档，只跑一次，不按内部步骤重复跑。已有用例覆盖的未改路径不另设验收，提交和部署复用这次的结果：

- 纯文档：检查 diff 和链接。
- 代码：`npm test`、`npm run lint`。
- 依赖、构建、容器：`npm run verify`。
- MCP、OAuth：在“代码”这一档的基础上加 `npm run test:oauth`。

测试使用隔离 MongoDB 和 fake transport，不调用真实 Gemini/R2。界面变更另按[前端检查](./docs/frontend.md#改完检查)核对实际交互。

## 部署

获得授权后执行 `npm run deploy -- <commit> --skip-tests`（提交须已通过上面的验证）。结果以脚本健康检查为准，脚本失败时会自动回退；可以再发一次公网请求确认。手工回退只恢复上一个正常镜像，不重放写请求。README 只覆盖更新“生产”那一行，不追加历史，也不新增发布记录或审查文件。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
