# 现有前端实现

这是从源码提取的技术快照。产品事实见 `PRODUCT.md`，行为与安全契约见 `SPEC.md`。公开页面沿用下述“路书”视觉系统做局部优化，不另起第二套 token 或组件体系。

## 入口与样式来源

- 公共首页：`src/app/page.tsx` + `GuideSearch`（刊头、搜索、目的地筛选、攻略网格）/ `GuideCard`。
- 攻略详情：`src/app/guides/[slug]/page.tsx`，逐日行程、跳转目录、实用板块、路线文件与资料附件（GPX/KML/PDF）下载、来源及复制公开链接。
- 共享刊头：`SiteHeader`（品牌印章 + 导航 + 主题按钮）用于首页、详情页与 404；`ContourArt`（纯装饰等高线 SVG，`aria-hidden`）只出现在首页与详情页的刊头。
- 管理页面：`src/app/admin/`，共享 `GuideEditor`（含封面上传、行程编排与附件管理）；`src/app/admin/layout.tsx` 挂右下角悬浮主题按钮。
- 全局页面壳与主题脚本：`src/app/layout.tsx`（`localStorage` 键 `travel-cards-theme`，写入 `html[data-theme]`）。
- **样式值以 `src/app/globals.css` 为准**；以下仅用于定位现有系统。

## 视觉方向

主题取自攻略内容本身（秦岭、陕西周边自驾与徒步）：冷灰绿“雾纸”底、深松墨刊头配等高线、一个朱砂印章色作为唯一强调。不用米色／赭石，也不用暗底霓虹。

| CSS token | 浅色 | 深色 | 用途 |
| --- | --- | --- | --- |
| `--ink` | `#102529` | `#e8f0ee` | 主要文字 |
| `--ink-soft` | `#2f474c` | `#c0d0cc` | 正文、次级文字 |
| `--muted` | `#55686c` | `#92a6a2` | 摘要、说明（对 `--paper` ≥ 5.1:1） |
| `--paper` | `#eef2f0` | `#0b1517` | 页面背景 |
| `--surface` / `--surface-tint` | `#ffffff` / `#e4ebe8` | `#12201f` / `#182a29` | 面板、输入框 / 引用与弱分组 |
| `--line` | `#d0dbd7` | `#29403e` | 1px 分隔线 |
| `--green` | `#0c6a5a` | `#6fc6ae` | 主要操作、焦点、时间标签 |
| `--accent` | `#b8321f` | `#ff8f78` | 天数、文件格式等唯一强调 |
| `--masthead` / `--masthead-ink` / `--masthead-muted` | `#11302e` / `#f1f6f3` / `#b5c9c3` | `#0f2827` / `#eef5f2` / `#a5bbb5` | 刊头底色与文字 |
| `--masthead-accent` | `#ff9b85` | `#ff9b85` | 刊头内主按钮、品牌印章 |

- 单一系统无衬线字体族（`--font-sans`，含 PingFang / HarmonyOS / Noto Sans SC 等中文 fallback），靠字重分层；不下载远程字体，数字用 `tabular-nums`。
- 正文三档字号：`--text-lg` 1.375rem（区块标题）、`--text-md` 1rem（正文）、`--text-sm` .875rem（元信息、标签）。`.display-title`（首页／详情 h1、404）与品牌字标不受此限，字重 900、字距 -0.035em。
- 全站容器最大 1180px；正文段落最长 65ch。按钮最小高度 44px，搜索框 56px。交互过渡写明属性，统一 `--ease`（`cubic-bezier(.22,1,.36,1)`），约 160ms。
- 不使用眉标、装饰徽章或胶囊标签；卡片元信息（天数 · 含离线轨迹 · 目的地）用纯文字层级表达。管理页沿用 `.eyebrow`（句式大小写、强调色小字）与 `.panel`，仅随 token 换色。

## 布局与响应式

- **首页**：刊头（品牌、“管理内容”、主题按钮）与 hero 同色延伸到页顶；hero 含 h1、一句说明、搜索框、目的地下划线标签（`aria-pressed`）。结果 ≥ 3 篇时第一张卡片跨 2 列 × 2 行（`.card-featured`，封面填满），其余三列网格。`#guides` 锚点保留在 hero 上。
- **详情页**：刊头内标题、元信息、简介和唯一主按钮“复制公开链接”；封面压在刊头下沿（桌面 16:9、手机 4:3，contain 保留完整图片，附原图链接）。随后是吸顶目录 `.toc`（天数、板块、资料、来源），正文用 `.guide-row`“左侧标签 + 右侧正文”的编辑式行：天数与地点数在左、时间线在右；实用板块、出行资料、参考来源同构，以 1px 分隔线分组而非嵌套卡片。
- 断点：≤1020px 两列网格、首卡改为 16:9 单行跨两列、行标签列收窄；≤760px 详情行改为纵向、隐藏左侧板块标签、下载按钮整行、主题按钮仅图标；≤540px 单列网格、首卡 4:3。
- 图片使用原生 img（支持管理员配置的图片域名）与 async decoding；有 `variants` 的封面用 `srcset` / `sizes`（首卡与普通卡各有 sizes），旧封面用原图。首页第一张卡片 eager / high priority，其余 lazy；无封面卡片显示目的地。
- 搜索清空后焦点返回输入框；卡片由单一链接提供点击与键盘入口。保留跳过导航链接与焦点轮廓。
- `prefers-reduced-motion: reduce` 下关闭平滑滚动与过渡、卡片位移与图片缩放。

## 已实现的交互约定

- OAuth 页面：`/admin/oauth/consent` 显示客户端名称、精确回调与 scopes，原生表单同意／拒绝；`/admin/oauth` 列出客户端并可撤销。页面 metadata 用 `same-origin` referrer，服务端拒绝缺失或 `null` Origin；登录 returnTo 只允许本站 authorize/consent。
- 搜索：服务端按 `q` 直出首屏结果；输入停顿 250ms 后远端查询，清空或改词取消旧请求，过期响应不回写；查询中、失败（可重新搜索）、无结果分别展示。
- 详情：正文行高 1.85；正文接入轻量防注入 Markdown 渲染器，支持响应式表格（横向拖动容器）、加粗、安全链接（带新窗口指示）与列表；`###` 子章节分化为渐进式披露的折叠抽屉；参考来源空态不展示，超过 3 条时可展开其余；语义锚点带 `scroll-margin-top` 与 `:target` 高亮；提示／警告用全包围边框；底部“返回全部攻略”“回到行程顶部”与复制链接。
- 编辑器：按 `day` 匹配行程，缩短已填写行程先确认；`beforeunload` 保护未保存修改；首次保存只更新 URL、不重建编辑器；服务端 `issues` 按字段显示并以 `role="alert"` 通知；`datetime-local` 按本地时间显示、以 UTC ISO 提交。
- 图片上传生成 480/960/1600px WebP `variants`，旧图片无 variants 时用原图。

## 修改后验证

按 `AGENTS.md` 的范围选检查。UI 改动用浏览器走一遍受影响页面（手机 390px + 桌面 1440px，明暗主题）；说明哪些未测（真实设备、读屏）。历次验证记录见 git 历史。
