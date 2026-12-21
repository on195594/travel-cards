# Travel Cards

中文旅行攻略工作台，由单一管理员和授权外部 AI 协作维护，攻略可公开展示和分享。

## 当前状态

- 生产：<https://travel.keyi.win>，运行 `96250a3`（升级 Mongoose 和相关依赖，修复 npm 审计报告的 7 项漏洞），OAuth 启用。回退：`npm run deploy -- ed1fa0d --skip-tests`，本机保留旧镜像 `travel-cards:git-<提交>`。
- 已实现：攻略 CRUD、发布与撤回，R2 封面和附件，应用内 Gemini 候选审核与本地输入保护、问答列表和表格，公开路书的行程速览与单日随行，`/mcp` 七个工具，以及 OAuth 管理员同意与撤销。
- 待做：在 Gemini 网页／手机端复验 `/mcp`（Gemini 仍用 2025 版握手，由无状态回退服务）。

文档：[SPEC](./SPEC.md)（契约）、[PRODUCT](./PRODUCT.md)、[AGENTS](./AGENTS.md)、[docs 导航](./docs/README.md)（含源码目录）。

[自适应界面方案](./docs/roadmaps/adaptive-ui.md)：P0、P1 的设计、验收与回退；P2 尚未实施。

## 本地配置

```bash
cp .env.example .env.local
printf '%s' '你的管理员密码' | node scripts/hash-admin-password.mjs
```

把输出的 `scrypt$...` 写入 `.env.local` 的 `ADMIN_PASSWORD_HASH`，再填写：

- `AUTH_URL`（默认 `http://localhost:3100`）、`AUTH_SECRET`（≥32 字符）、`ADMIN_EMAIL`
- `MONGODB_URI`（Compose 使用 Meemo 共用的 `mongodb` 服务）
- `HERMES_API_TOKEN`（可选，≥16 字符，兼容旧名 `API_TOKEN`）：受信任自动化使用，以 `Authorization: Bearer` 调用管理接口。它等同管理员权限（包括删除），不能交给外部 AI。
- `MCP_OAUTH_ENABLED`：开启 OAuth 和 `/mcp`，默认关闭
- `MCP_ALLOWED_ORIGINS`：额外允许的精确 Origin，逗号分隔；`AUTH_URL` 同源和 `https://gemini.google.com` 默认已允许
- R2 与 Gemini 变量：不配置时，只有对应功能不可用

## 接口

- `/api/*`：REST 与 OAuth 端点。
- `/mcp`：正式 MCP 入口，支持 `2026-07-28` 协议并无状态兼容 2025 版客户端，见 SPEC 3.3。

## 部署

```bash
npm run deploy -- <commit> [--skip-tests]
```

用指定提交构建镜像 `travel-cards:git-<commit>`（已存在就复用），默认先对镜像跑 `test:oauth`，再只替换 Web 容器（读取 `.env.local`，不动共用的 MongoDB 和 Nginx）并检查健康，失败自动回退。该提交已通过测试时加 `--skip-tests`。Nginx 用 Docker DNS 动态解析上游，容器重建不需要重载 Nginx。

## 本地开发

```bash
docker network inspect nginx-network >/dev/null 2>&1 || docker network create nginx-network
docker compose up -d --build   # Compose 只起 Web，接入 meemo_backend 和 nginx-network
```

不用 Docker：`npm ci && npm run dev -- --port 3100`（端口与 `AUTH_URL` 一致）。

## 验证

测试自动创建并清理临时 MongoDB，单次运行限时 15 分钟。

- `npm test`：Vitest（不要直接跑 `vitest`，否则没有测试库）
- `npm run lint`、`npm run typecheck`、`npm run build`
- `npm run verify`：以上全部 + `docker compose config`
- `npm run test:oauth`：HTTP smoke 与 OAuth/MCP 闭环，可用 `TRAVEL_CARDS_TEST_IMAGE=<image>` 指定镜像
- `node scripts/cleanup-orphaned-images.mjs`：扫描 R2 孤立文件（默认只预览，`--execute` 才删除）
