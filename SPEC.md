# Travel Cards Specification

产品行为、数据结构与权限的权威契约。运行状态与部署版本见 [README](./README.md#当前状态)，真实客户端验收记录见[接入路线图](./docs/roadmaps/ai-client-integration.md)。超出本文范围的新功能须先修订本文并经用户确认。

## 1. 目标

公开可浏览、由单一管理员和授权外部 AI 协作维护的中文旅行攻略工作台。管理员编辑攻略并发布为可分享的卡片／详情页。

- **应用内 Gemini 助手**：生成攻略草稿、基于攻略问答、给出调整建议，并用 Google Search 提供可点击来源。输出只是候选，不自动写库或发布。
- **受信任自动化（Hermes）**：通过管理员等价 API Token 直接创建、更新、发布、删除攻略。
- **外部 AI 客户端**（首个目标：Gemini 网页与手机 App）：经 OAuth 授权后通过 `/mcp` 读取、创建、修改、直接发布攻略并上传图片／附件；不能删除、撤回或管理配置。

## 2. 技术边界

- **Web**：Next.js App Router + TypeScript + Tailwind CSS，页面与 Route Handlers 同属一个应用。
- **数据库**：MongoDB + Mongoose，共用 Meemo 的 `mongodb` 服务与 `meemo_backend` 网络，不另起 MongoDB。
- **认证**：Auth.js 单管理员 Credentials 登录（密码哈希校验、JWT Session Cookie）。
- **AI**：Gemini Interactions API，模型由 `GEMINI_MODEL` 配置。
- **存储**：Cloudflare R2（S3 兼容 API），同源服务端中转上传，不用 presigned URL、R2 CORS 或 Worker 代理。
- **配置**：凭证只来自环境变量。缺少凭证时相关能力明确报配置错误，不假装成功；停用 Gemini／R2 不影响已有攻略的只读浏览。
- 测试默认使用 fake transport 和隔离 MongoDB；真实 Gemini／R2 调用需显式执行。

## 3. 用户与权限

### 3.1 访客

无需登录即可浏览已发布攻略的列表与详情页（封面、目的地、摘要、逐日行程、实用章节、附件下载、来源）。访客无法看到草稿，也不能访问管理、AI、上传接口。

### 3.2 管理员与自动化 Token

- **管理员**：Web 后台登录，可新建、编辑、预览、发布、撤回、删除攻略，上传图片／附件，调用应用内 AI 并显式采纳其建议。
- **API Token**：`Authorization: Bearer <HERMES_API_TOKEN>`（兼容 `API_TOKEN`），长度 ≥16，常数时间比对。权限与管理员等价（含删除），只用于受信任的自动化，不得交给外部 AI。Token 写请求不受浏览器同源 CSRF 拦截。
- 管理页面要求管理员 Session；写 API 要求管理员 Session 或有效 Token，不信任客户端自报的“管理员”标志。管理员 REST 拒绝受限 OAuth 令牌。

### 3.3 外部 AI 客户端（OAuth + MCP）

**权限**

- 角色 `restricted-ai`，实际权限取角色上界与令牌 scopes 的交集，缺少 scope 一律拒绝。
- 可用 scopes：`guide.read`、`guide.create`、`guide.update`、`guide.publish`、`image.upload`、`attachment.upload`。`guide.read` 是发现工具所需的基础 scope。
- 上传图片或附件后若要直接关联到某篇攻略，还需 `guide.update` 和 `expectedRevision`；服务端先校验攻略存在且 revision 匹配，再下载、写 R2，最终写库仍做 revision 原子比较。发生竞争时返回 409，不覆盖他人内容，也不自动重放。
- 发布遵守与管理员相同的完整性、slug 唯一性与 revision 校验，不需要管理员逐篇审批。
- 外部 AI 只经 `/mcp` 调用共享的 Guide 业务规则，不直接访问数据库，不暴露删除、撤回、配置、通用执行或凭证类工具。权限在服务端强制执行，不展示某个工具不等于鉴权。

**OAuth**

- 发现、注册、授权、换码与 `/mcp` 由 `MCP_OAUTH_ENABLED=true` 开启，默认关闭。
- 只支持授权码模式，强制 S256 PKCE、`state`、精确注册的 HTTPS redirect URI，以及绑定到服务端 `AUTH_URL` 的规范 `/mcp` resource。不支持 implicit、密码、client credentials 和 refresh token。
- DCR 支持 `none`、`client_secret_basic`（默认）、`client_secret_post`。注册本身不授予任何权限；注册入口限制请求体大小，并有每小时全局配额。注册时省略 scope，则可申请范围默认为全部六个 scopes；授权请求省略 scope 时只给只读。
- 管理员登录后查看客户端名称、回调地址和所申请的权限，明确同意后签发一次性、5 分钟有效的授权码；同意意图存在服务端、单次消费，表单不能自报 scopes 或客户端。同意与撤销需要管理员 Session 且同源，API Token 不能代替。
- 访问令牌是不透明的随机长效凭证（100 年，管理员可随时撤销），数据库只存 SHA-256 摘要与绑定信息，明文只在签发时返回一次。动态 client secret 同样只存摘要。
- 每次请求都校验令牌的撤销状态、到期时间、resource、客户端绑定和 scopes，不缓存授权结果。撤销客户端会使其授权码、令牌和待确认意图全部失效；已经通过认证、正在执行的操作不受影响。
- 路由：`/api/*` 是 REST（含 `/api/oauth/*`），`/mcp` 是唯一的业务 MCP 入口，资源元数据在 `/.well-known/oauth-protected-resource/mcp`。

**`/mcp` 协议**

- 使用官方 `@modelcontextprotocol/server`，只支持 `2026-07-28` 现代协议；关闭旧协议回退、SSE、订阅与 `listChanged`。只支持旧握手的客户端无法接入。
- 协议细节交给 SDK；应用层负责开关、CORS 与 Origin、OAuth 挑战（无效令牌 401、权限不足 403 并附 step-up 挑战）、2 MiB 有界读取、进入工具前的 scope 检查、120 次/分钟持久限流（`429` + `Retry-After`）以及 `no-store`。
- 工具声明如实：写工具标 `readOnlyHint: false`、`destructiveHint: true`，上传工具标 `openWorldHint: true`。不靠误标只读或绕过 OAuth 同意来减少客户端审批。
- 业务错误（409、404 等）原样返回、不自动重试。`list_guides` 支持 `q` 和 `limit`（1–100，默认 100）并返回 `hasMore`，不承诺分页；写工具可选 `responseMode: "summary"`，只返回 id、slug、状态和新 revision。

### 3.4 MCP 连接探针

`/api/mcp-probe` 公开、无需认证，只提供返回固定非敏感信息的 `connection_check`：不读攻略、数据库或凭证，不调用 Gemini／R2，不接受参数，不记录请求体和认证头。采用无状态 JSON 方式，校验 Origin、协议并有界读取。连通只能证明传输可用。

## 4. 功能范围

### 4.1 攻略管理

- 字段见第 5 节。草稿可以不完整；只有显式发布，或在创建时声明发布且通过完整性校验后，公开 URL 才可访问。
- 编辑器：有未保存内容时，离开、刷新、后退前都要提醒；保存等待期间继续输入的内容保留，并标为未保存；缩短天数会删掉已填写的行程时先确认（按行程的 `day` 归属判断，兼容稀疏或乱序的行程）。保存失败时指出具体字段和行程序号。来源时间按浏览器本地时区编辑，以 UTC 存储。
- 并发编辑时，后提交者收到 409 和可恢复的提示，不静默覆盖。

### 4.2 公开展示

- “旅行卡片”就是同一篇攻略的列表卡片、Open Graph 预览和详情页，不另建 Card 模型。详情 URL 是 `/guides/[slug]`。
- 详情页包含逐日行程、实用章节的跳转目录、附件下载、来源（含访问时间，并提示出发前向官方复核），以及复制公开链接。
- 图片：保留原图，上传时另生成 480/960/1600px 宽的 WebP（不放大，动画取首帧），页面按显示宽度选用；没有展示尺寸的历史图片继续用原图。图片对象使用唯一键和长期不可变缓存，攻略 HTML 与 API 设为 `no-store`。图片转换失败时不报告上传成功。

### 4.3 应用内 AI 助手

只有三个服务端动作，统一返回 `AiResult`：

- `generateGuideDraft(input)`：生成完整但未保存的攻略候选；
- `reviseGuide(existingGuide, instruction)`：生成修改候选，不覆盖原文；
- `answerGuideQuestion(existingGuide, question)`：只基于目标攻略作答，用到联网事实时附来源。

约束：

- 生成至少需要目的地、天数、出行时间或季节、预算、同行人和偏好；缺少关键项时返回 `clarification`，不自行假设。
- 只用同时支持 Google Search 与 structured output 的模型。`sources` 由服务端从 grounding metadata 组装，不采用模型自行写出的 URL；模型能力不匹配时报配置错误，不静默去掉引用或结构校验。
- 结构化输出先通过 schema 校验才交给 UI；有超时和单次请求上限，不做无限重试；失败可以重试，不生成伪造攻略。
- 提示词中不放任何凭证；不接收调用方提供的系统提示词或工具定义，用户内容一律视为不可信数据。
- AI 没有发布、删除、上传或任意写库的能力，管理员点击“采纳”后候选才写入攻略。不引入 Agent 框架。

### 4.4 关键词搜索

- 对标题、目的地、简介做大小写不敏感的子串匹配；关键词最多 200 字符，正则先转义。访客只能搜到已发布攻略。
- 首页 `?q=` 可直达分享，由服务端渲染匹配结果；区分加载中、失败（可重试）和无结果；旧请求不能覆盖新的查询状态。目的地快捷入口不随搜索词变化。
- 不做全文索引、分页或复杂筛选。

### 4.5 配置管理（未实现）

管理员后台计划管理非敏感应用设置，字段在实现前确定。凭证不进后台，也不回传给外部 AI。

## 5. 数据契约

整个应用只有一个 `Guide` 聚合。

```ts
type GuideStatus = "draft" | "published";

type SourceRef = {
  title: string;
  url: string;
  accessedAt: string;
  citedText?: string;
};

type ItineraryDay = {
  day: number;
  title: string;
  items: Array<{
    time?: string;
    place: string;
    description: string;
    tips?: string;
  }>;
};

type GuideAttachment = {
  id: string;
  name: string;
  type: "gpx" | "kml" | "pdf" | "other";
  size: number;
  objectKey: string;
  publicUrl: string;
  description?: string;
};

type Guide = {
  id: string;
  title: string;
  slug?: string;
  destination: string;
  excerpt: string;
  days: number;
  coverImage?: {
    objectKey: string;
    publicUrl: string;
    alt: string;
    variants?: Array<{ objectKey: string; publicUrl: string; width: number; height: number }>;
  };
  itinerary: ItineraryDay[];
  sections: Array<{
    kind: "transport" | "stay" | "food" | "budget" | "safety" | "other";
    title: string;
    body: string;
  }>;
  sources: SourceRef[];
  attachments: GuideAttachment[];
  status: GuideStatus;
  revision: number;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
};

type GuideCandidate = Omit<
  Guide,
  "id" | "slug" | "coverImage" | "attachments" | "status" | "revision" | "publishedAt" | "createdAt" | "updatedAt"
>;

type GuideAnswer = {
  answer: string;
  sources: SourceRef[];
};

type AiResult<T> =
  | { kind: "candidate"; data: T }
  | { kind: "clarification"; questions: string[] };
```

约束：

- slug 在发布时生成，必须唯一（部分唯一索引），发布后不再改变。
- `days >= 1`；行程的 day 不重复，且不超过 `days`。
- 已发布的攻略必须有标题、slug、目的地、简介、带 alt 的封面，以及至少一天行程。
- 来源 URL 只能是 http(s)；`accessedAt` 以 ISO datetime 输出，输入接受日期或常见日期时间格式，不带时区的按 UTC 处理。
- `revision` 从 1 开始；PATCH 必须带上读取时的 revision，不一致时返回 409。
- 图片和附件只保存 R2 object key、公开 URL 和元数据。删除攻略不会删除 R2 对象，孤立对象由 `scripts/cleanup-orphaned-images.mjs` 手动清理。
- AI 候选里没有 slug、封面、附件、状态、revision 和时间戳。
- 破坏性 schema 变更前必须先备份，并写好恢复步骤。

## 6. 服务端接口

- `GET /api/guides`：公开请求只返回已发布攻略；管理员或 Token 可用 `?scope=admin` 查看草稿；`?q=` 搜索。
- `POST /api/guides`：新建草稿；带 `publish: true` 或 `status: "published"` 且通过完整性校验时直接发布。
- `GET/PATCH/DELETE /api/guides/[id]`：读取、修改（需 revision）、删除。
- `POST /api/guides/[id]/publish`、`/unpublish`：发布、撤回（撤回时清空 `publishedAt`）。
- `POST /api/uploads`、`POST /api/attachments`：上传图片、附件。
- `POST /api/ai/generate`、`/revise`、`/answer`：应用内 AI。
- `GET /api/health/live`（固定返回 200）、`GET /api/health/ready`（探测 MongoDB，失败返回 503）。

以上管理与写接口都要求管理员 Session 或 API Token，并校验请求体，返回稳定的错误结构。

## 7. 安全

- `.env*`（示例文件除外）不进 Git；凭证不进日志、浏览器 bundle 或模型提示词。
- JSON 写请求在鉴权后、解析前限制为 2 MiB，以有界方式流式读取。
- 上传：读 body 前就拒绝声明长度超出上限的请求（图片 10 MiB + 64 KiB，附件 20 MiB + 64 KiB）；解析后按实际大小再校验一次（图片 10 MiB，GPX/KML 10 MiB，PDF 20 MiB）。还要校验格式白名单和文件签名。图片只允许 JPEG/PNG/WebP。object key 由服务端生成，图片和附件分别放在 `guides/`、`attachments/` 前缀下；附件强制 `Content-Disposition: attachment`。
- MCP 通过 URL 下载图片／附件：只接受不带用户凭证的 HTTPS；每一跳重定向都重新校验主机及其全部 DNS 地址，并把连接固定到校验过的地址，同时仍按原主机名校验证书；拒绝内网、回环、链路本地、保留地址及 IPv6 特殊地址。最多 5 跳，总期限 15 秒，读取量受上述大小上限约束。
- Markdown 和结构化正文渲染时防脚本注入，不输出未经净化的 HTML。
- 公开页面不泄露草稿、内部错误、提示词、凭证或供应商的原始响应。

## 8. 非目标

- 多用户注册、作者主页或用户生成内容；
- 收藏、点赞、评论、关注；
- 标签筛选、全文索引和复杂检索；
- 自动发布到社交平台；
- 地图路线优化、实时导航或预订；
- 支付、通知、离线 App；
- 应用内 AI 自动发布、自主循环或后台常驻 Agent；
- 多模型路由、向量数据库或 RAG；
- 自动清理 R2 孤立对象。
