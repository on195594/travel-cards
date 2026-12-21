# Travel Cards Specification

产品行为、数据结构与权限的权威契约。运行状态见 [README](./README.md#当前状态)，外部客户端验收见[接入路线图](./docs/roadmaps/ai-client-integration.md)。超出本文的新功能先修订本文并经用户确认。

## 1. 目标

公开浏览、由单一管理员和授权外部 AI 协作维护的中文旅行攻略工作台。攻略发布后即为可分享的卡片与详情页。

- **应用内 Gemini 助手**：生成草稿、回答问题、给出修改建议，附 Google Search 来源。输出只是候选，不写库、不发布。
- **受信任自动化（Hermes）**：用管理员等价的 API Token 创建、更新、发布、删除攻略。
- **外部 AI 客户端**（首个目标：Gemini 网页与 App）：经 OAuth 授权后通过 `/mcp` 读取、创建、修改、发布攻略并上传图片／附件；不能删除、撤回或管理配置。

## 2. 技术边界

- Next.js App Router + TypeScript + Tailwind CSS，页面与 Route Handlers 同属一个应用。
- MongoDB + Mongoose，共用 Meemo 的 `mongodb` 服务与 `meemo_backend` 网络，只使用逻辑库 `travel_cards`。
- Auth.js 单管理员 Credentials 登录（密码哈希、JWT Session Cookie）。
- Gemini Interactions API，模型由 `GEMINI_MODEL` 配置。
- Cloudflare R2（S3 API），服务端中转上传，不用 presigned URL。
- 凭证只来自环境变量；缺少时对应能力报配置错误，不影响已发布攻略的浏览。

## 3. 用户与权限

### 3.1 访客

无需登录浏览已发布攻略的列表与详情。看不到草稿，不能访问管理、AI 和上传接口。

### 3.2 管理员与自动化 Token

- **管理员**：后台登录，可新建、编辑、发布、撤回、删除攻略，上传图片／附件，使用应用内 AI 并显式采纳建议。
- **API Token**：`Authorization: Bearer <HERMES_API_TOKEN>`（兼容 `API_TOKEN`），≥16 字符，常数时间比对。权限与管理员等价（含删除），只给受信任自动化，不交给外部 AI；不受浏览器同源 CSRF 检查。
- 写 API 要求管理员 Session 或有效 Token。管理员 REST 拒绝 OAuth 令牌。

### 3.3 外部 AI 客户端（OAuth + MCP）

**权限**

- 角色 `restricted-ai`，权限取角色上界与令牌 scopes 的交集。
- scopes：`guide.read`（基础，必需）、`guide.create`、`guide.update`、`guide.publish`、`image.upload`、`attachment.upload`。
- 上传后直接关联到攻略还需 `guide.update` 和 `expectedRevision`；revision 不匹配返回 409，不覆盖、不自动重放。
- 发布遵守与管理员相同的完整性、slug 唯一与 revision 校验。
- 外部 AI 只经 `/mcp` 调用共享的 Guide 业务规则；不暴露删除、撤回、配置、通用执行或凭证类工具。权限由服务端强制，隐藏工具不等于鉴权。

**OAuth**

- `MCP_OAUTH_ENABLED=true` 开启发现、注册、授权、换码与 `/mcp`，默认关闭。
- 只支持授权码 + S256 PKCE，要求 `state`、精确注册的 HTTPS redirect URI 和规范 resource（`AUTH_URL` 下的 `/mcp`）。不支持 implicit、密码、client credentials、refresh token。
- DCR 支持 `none`、`client_secret_basic`（默认）、`client_secret_post`；注册不授予权限，有请求体上限和每小时全局配额。注册省略 scope 时可申请全部 scopes；授权请求省略 scope 时只给 `guide.read`。
- 管理员登录并在同源页面明确同意后签发授权码（一次性、5 分钟）。同意意图存在服务端、单次消费，表单不能自报 scopes 或客户端；API Token 不能代替同意或撤销。
- 换码由服务端直接实现：先原子消费授权码，再核对客户端、redirect URI 与 PKCE，任一不符返回 `invalid_grant`，失败的码不能重用。
- 访问令牌为不透明随机串（100 年，可随时撤销），库中只存 SHA-256 摘要；client secret 同样只存摘要。
- 每次请求都检查令牌的撤销、到期、resource，以及客户端仍有效且已获同意。撤销客户端使其授权码、令牌和待确认意图全部失效。
- 资源元数据在 `/.well-known/oauth-protected-resource/mcp`。

**`/mcp` 协议**

- 使用官方 `@modelcontextprotocol/server`，支持 `2026-07-28` 协议；2025 版客户端（Gemini 网页／App 目前仍用旧握手）由 SDK 无状态回退服务，鉴权、scope 检查和限流与新协议相同。关闭订阅与 `listChanged`；新协议响应不用 SSE。
- 应用层负责：开关、CORS 与 Origin、OAuth 挑战（401 无效令牌，403 权限不足附 step-up scope）、8 MiB 有界读取（容纳 4 MiB 图片编码后的 JSON）、拒绝 JSON-RPC 批量请求、进入工具前的 scope 检查、每令牌 120 次/分钟的进程内限流（429 + `Retry-After`；单容器部署，重启清零）和 `no-store`。
- 写工具标 `readOnlyHint: false`、`destructiveHint: true`，可能抓取外部 URL 的工具（含 `create_guide` 与 `update_guide`）标 `openWorldHint: true`。
- 所有工具成功时，`content[0].text` 是完整载荷的 JSON，与 `structuredContent` 相同。写入结果的 `guide.publicUrl` 只在已发布时给出，草稿为 `null`。
- `create_guide` 和 `update_guide` 均可用 `coverImageUrl`（公开 HTTPS）或 `coverImageBase64` 代替已有 `coverImage`；两种来源互斥，均需 `image.upload`。Base64 支持纯编码或 data URI，解码后不超过 4 MiB，仅 JPEG、PNG、WebP；可选 `coverImageMimeType` 必须与图片一致。下载、转码或上传失败不写攻略。`upload_image` 返回原图的 `url` 和含变体的 `coverImage`。
- MCP 创建与更新的简介可写 `excerpt` 或 `summary`（不可同时提供）。写入时仅规整提供的行文箭头和段落空白，不改链接目标或未传字段。`itinerary[].dayIntro` 可省略；专题按需提供，正文支持 GFM 表格与小标题分组。
- `update_guide` 携带 `expectedRevision`，按 id 或当前 slug 定位；带 id 时仍可修改未锁定的 slug。只替换显式提供的顶层字段，数组整项替换；`summary` 是 `excerpt` 的别名，不能同时提供。可单改 `coverImageAlt`；换图未指定 alt 时沿用已有描述。`publish: true` 可与修改一起原子发布，仍需非空 alt 及 `guide.publish`。
- `create_guide` 显式 slug 加 `upsertBySlug: true` 需要 `guide.update`，同 slug 时按创建输入覆盖内容，保留已发布状态并递增 revision；默认仍拒绝重复 slug。
- 无状态入口不要求 Session ID。携带未知 ID 返回 404 `SESSION_NOT_FOUND`，去掉该头即可重连；无效凭证优先返回 401 `invalid_token`。错误正文含 `error.code` 和 `error.message`。
- 工具入参或写入被拒绝时，`isError: true`，JSON 文本与 `structuredContent` 同为 `{ ok: false, error: { code, message, field? } }`。校验、不存在、封面处理失败、冲突分别为 `VALIDATION_ERROR`、`NOT_FOUND`、`IMAGE_UPLOAD_FAILED`、`CONFLICT`；具体字段使用 `itinerary[0].title` 形式。冲突后须重新读取，不自动重试。`list_guides` 支持 `q`、`limit`（1–100，默认 100）并返回 `hasMore`；写工具可选 `responseMode: "summary"`。

## 4. 功能范围

### 4.1 攻略管理

- 字段见第 5 节。草稿可以不完整；显式发布或创建时声明发布且通过完整性校验后，公开 URL 才可访问。
- 编辑器：有未保存内容时离开前提醒；保存期间继续输入的内容保留；缩短天数会删掉已填写行程时先确认；校验失败指出具体字段和行程序号；来源时间按本地时区编辑、UTC 存储。
- 请求超时或失败时提示刷新核对；并发编辑由 revision 检查返回 409，不静默覆盖。

### 4.2 公开展示

- 卡片就是同一篇攻略的列表卡片、Open Graph 预览和详情页（`/guides/[slug]`），不另建 Card 模型。
- 详情页含逐日行程、实用章节目录、附件下载、来源（含访问时间）和复制链接。
- 完整路书为默认视图。多日行程可展开速览，或按实际行程顺序切换单日随行，返回全文定位到所选日。均来自同一篇已发布攻略，不持久化读者的选择，不调用模型。保留原有公开链接和目录定位；无脚本时完整正文仍可读。
- 图片保留原图，并生成 480/960/1600px WebP（不放大，动画取首帧），按显示宽度选用。图片对象用唯一键和长期不可变缓存；攻略 HTML 与 API 为 `no-store`。
- 首页列表、目的地、详情和 sitemap 读取服务端数据缓存；攻略的任何写入都立即使其失效，下一次访问读到最新数据。搜索结果不缓存。

### 4.3 应用内 AI 助手

三个服务端动作，统一返回 `AiResult`：`generateGuideDraft`、`reviseGuide`、`answerGuideQuestion`。

- 生成需要目的地、天数、出行时间、预算、同行人和偏好；缺少时返回 `clarification`。
- 只用同时支持 Google Search 与 structured output 的模型。`sources` 由服务端从 grounding metadata 组装，不采用模型写出的 URL。
- 输出经 schema 校验后才交给 UI；有超时，不无限重试。
- 提示词不含凭证，不接受调用方提供的系统提示词或工具定义。
- AI 不能发布、删除、上传或写库；管理员点击“采纳”后候选才进入编辑器。不引入 Agent 框架。
- 生成、调整均可在采纳前查阅完整候选。存在原内容时，对照发起请求时的草稿，突出日程、专题和来源的增删改。保留两侧原序与访问时间，不单独标注日程移动或来源时间更新。澄清、问答和失败结果不可采纳。
- 只支持整体采纳 `GuideCandidate`。请求发出后，若当前稿在候选覆盖范围内与请求基线不同，保留当前稿和候选供对照，禁止用旧候选覆盖。仅 slug、封面或附件改变不阻止采纳，保留其最新值。
- 放弃不改草稿；采纳只修改本地编辑内容，不写库、不改变发布状态或 revision。保存和发布仍按 §4.1 执行。外部 AI 的 MCP 写入不经过此审核。
- 管理端问答支持文字、列表与表格。模型正文中的链接只作文字展示，不执行 HTML；可点击的参考来源只来自服务端处理的 `sources`。

### 4.4 关键词搜索

- 对标题、目的地、简介做大小写不敏感的子串匹配，关键词 ≤200 字符并转义。访客只能搜到已发布攻略。
- 首页 `?q=` 服务端渲染匹配结果，区分加载中、失败和无结果。
- 不做全文索引、分页或复杂筛选。

## 5. 数据契约

整个应用只有一个 `Guide` 聚合。

```ts
type GuideStatus = "draft" | "published";

type SourceRef = { title: string; url: string; accessedAt: string; citedText?: string };

type ItineraryDay = {
  day: number;
  title: string;
  dayIntro?: string;
  items: Array<{ time?: string; place: string; description: string; tips?: string }>;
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
  sections: Array<{ kind: "transport" | "stay" | "food" | "budget" | "safety" | "other"; title: string; body: string }>;
  sources: SourceRef[];
  attachments: GuideAttachment[];
  status: GuideStatus;
  revision: number;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
};

type GuideCandidate = Omit<Guide, "id" | "slug" | "coverImage" | "attachments" | "status" | "revision" | "publishedAt" | "createdAt" | "updatedAt">;
type GuideAnswer = { answer: string; sources: SourceRef[] };
type AiResult<T> = { kind: "candidate"; data: T } | { kind: "clarification"; questions: string[] };
```

约束：

- slug 发布时生成，唯一（部分唯一索引），发布后不变。
- `days >= 1`；行程 day 不重复且不超过 `days`。
- 已发布攻略必须有标题、slug、目的地、简介、带 alt 的封面和至少一天行程。
- 来源 URL 只能是 http(s)；`accessedAt` 输出 ISO datetime，无时区输入按 UTC。
- `revision` 从 1 开始；写操作必须带读取时的 revision，不一致返回 409。
- 图片和附件只存 object key、公开 URL 和元数据。删除攻略不删 R2 对象，孤立对象用 `scripts/cleanup-orphaned-images.mjs` 手动清理。
- 破坏性 schema 变更前先备份并写好恢复步骤。

## 6. 服务端接口

- `GET /api/guides`：公开只返回已发布；管理员或 Token 可用 `?scope=admin` 看草稿；`?q=` 搜索。列表项形状供 Hermes 使用，保持稳定。
- `POST /api/guides`：新建草稿；带 `publish: true` 或 `status: "published"` 且通过校验时直接发布。
- `GET/PATCH/DELETE /api/guides/[id]`：读取、修改（需 revision）、删除。
- `POST /api/guides/[id]/publish`、`/unpublish`：发布、撤回（撤回清空 `publishedAt`）。
- `POST /api/uploads`、`POST /api/attachments`：上传图片、附件。
- `POST /api/ai/generate`、`/revise`、`/answer`：应用内 AI。
- `GET /api/health/live`（固定 200）、`GET /api/health/ready`（探测 MongoDB，失败 503）。

管理与写接口要求管理员 Session 或 API Token，校验请求体，错误结构稳定。

## 7. 安全

- `.env*`（示例除外）不进 Git；凭证不进日志、浏览器 bundle 或提示词。
- JSON 写请求在鉴权后有界流式读取：`/mcp` 为 8 MiB，其余默认 2 MiB。
- 上传：先按声明长度拒绝（图片 10 MiB + 64 KiB，附件 20 MiB + 64 KiB），解析后按实际大小再校验（图片、GPX/KML 10 MiB，PDF 20 MiB），并校验格式白名单与文件签名。图片只允许 JPEG/PNG/WebP。object key 由服务端生成；附件强制 `Content-Disposition: attachment`。
- MCP 按 URL 下载：只接受不带凭证的 HTTPS；每跳重定向都重新校验主机及全部 DNS 地址并固定连接到校验过的地址；拒绝内网、回环、链路本地、保留地址；最多 5 跳、总期限 15 秒，受大小上限约束；上游失败直接报错，不重试。
- Markdown 与结构化正文渲染时防脚本注入。
- 公开页面不泄露草稿、内部错误、提示词、凭证或供应商原始响应。

## 8. 非目标

- 多用户、作者主页、用户生成内容；收藏、点赞、评论、关注；
- 标签筛选、全文索引、复杂检索、分页；
- 自动发布到社交平台；地图路线优化、导航、预订；支付、通知、离线 App；
- 应用内 AI 自动发布、自主循环或常驻 Agent；多模型路由、向量数据库、RAG；
- 自动清理 R2 孤立对象；公开的 MCP 连接探针；
- 非敏感配置后台（暂缓，需要时先修订本文）。
