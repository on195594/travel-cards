# 现有前端实现

这是从源码提取的技术快照。产品事实见 `PRODUCT.md`，行为与安全契约见 `SPEC.md`。公开页面与管理后台统一采用“晴空图志（Alpine Cobalt Atlas）”视觉系统，不另起第二套 token 或组件体系。

## 入口与样式来源

- 公共首页：`src/app/page.tsx` + `GuideSearch`（吸顶页眉、标题与搜索框、目的地滑轨、攻略网格）/ `GuideCard`。
- 攻略详情：`src/app/guides/[slug]/page.tsx`，深海蓝墨顶部导览、自适应画框封面、吸顶跳转目录、逐日行程、实用板块、路线文件与资料附件（GPX/KML/PDF）下载、参考来源及复制公开链接。
- 共享页眉与页脚：`SiteHeader`（层叠路书山峰品牌印章 + 导航 + 内联 SVG `ThemeToggle`）用于首页、详情页、404 与管理后台；`SiteFooter`（深海蓝墨底栏 colophon）用于全部公开页面；`AtlasGridArt`（纯装饰测绘经纬网格 SVG，`aria-hidden`）用于首页与详情页刊头。
- 管理页面：`src/app/admin/`，共享 `GuideEditor`（含封面上传、行程编排与附件管理）；`src/app/admin/layout.tsx` 复用带 `hardNav` 的 `SiteHeader`，确保在编辑器点击品牌返回首页时触发 `beforeunload` 离开保护。
- 全局页面壳与主题脚本：`src/app/layout.tsx`（`localStorage` 键 `travel-cards-theme`，写入 `html[data-theme]`）。
- **样式值以 `src/app/globals.css` 为准**；以下仅用于定位现有系统。

## 视觉方向

主题取自高海拔图志与户外路书（晴空画廊白、深海蓝墨、阿尔卑斯钴蓝强调）：全站以高对比轻盈画廊底展示攻略网格与正文，详情页以深海蓝墨刊头托举画框封面，用单一钴蓝承担焦点与主操作。不用米色／赭石，也不用暗底霓虹。

| CSS token | 浅色 | 深色 | 用途 |
| --- | --- | --- | --- |
| `--ink` | `#0E1726` | `#EEF2F8` | 主要文字 |
| `--ink-secondary` | `#2B374B` | `#C5D0E0` | 正文、次级文字 |
| `--muted` | `#526077` | `#8B9CB5` | 摘要、说明（对比度 ≥ 5.8:1） |
| `--bg` | `#F6F7F9` | `#0B111B` | 页面背景 |
| `--surface` / `--surface-subtle` | `#FFFFFF` / `#EDF0F5` | `#111A29` / `#182438` | 卡片、输入框 / 表格表头与弱分组 |
| `--border` | `#D7DEE8` | `#23324A` | 1px 分隔线 |
| `--accent` / `--accent-hover` | `#1B4DFF` / `#123AD1` | `#6E98FF` / `#8EB0FF` | 唯一强调、主按钮、焦点、天数 |
| `--canvas-dark` / `--canvas-dark-ink` / `--canvas-dark-muted` | `#0E1B33` / `#F2F6FC` / `#A9BAD4` | `#070C15` / `#F0F4FA` / `#9BAEC8` | 详情刊头、页脚底栏与无封面画板 |
| `--canvas-dark-accent` | `#7DA3FF` | `#7DA3FF` | 深色刊头内品牌印章与焦点轮廓 |

- 单一系统无衬线字体族（`--font-sans`，包含 Lato 与 PingFang SC / Noto Sans CJK SC 等中文 fallback），靠字重分层；不下载远程字体，数字使用 `tabular-nums`。
- 正文严格三档字号：`--text-lg` 1.375rem（区块标题、卡片标题、天数）、`--text-md` 1rem（正文、列表、表单、按钮）、`--text-sm` 0.875rem（导航、元信息、表格、提示）。`.display-title`（首页／详情 h1、404）、后台 `h1` 与品牌字标 `.brand` 不受此限，字重 800、紧字距 `-0.025em` 至 `-0.035em`。
- 全站容器最大 1200px；正文段落最长 65ch。按钮最小高度 44px，搜索框 52px。交互过渡写明属性，统一 `--ease`（`cubic-bezier(0.22, 1, 0.36, 1)`），约 160ms–200ms。
- 全站（含后台与登录页）不使用 `.eyebrow` 眉标、装饰徽章或胶囊标签；卡片元信息（天数 · 含离线轨迹 · 目的地）用纯文字层级表达；仅数据行/状态格保留语义 `.status` 标识。

## 布局与响应式

- **首页**：内容优先布局，吸顶顶栏下紧接轻量刊头（`<h1>`、一句说明、搜索框与右侧渐变淡出的目的地下划线滑轨）。结果 ≥ 3 篇时首张卡片横跨整行（`.card-featured` 桌面左右分栏展幅），使封面与核心信息直接落在首屏内，其余按三列网格排列；`#guides` 锚点保留在刊头上。
- **详情页**：深海蓝墨刊头（无缝延伸至页顶 `y = 0`）呈现标题、元信息、多段换行简介（`white-space: pre-line`）和唯一主按钮“复制公开链接”；封面置于贴合图片比例的画框 `.cover-frame` 中（`width: fit-content; max-height: 580px`），横图铺展、方图或竖图无灰边裁切，附原图链接。随后是吸顶目录 `.toc`（天数、板块、资料、来源），正文用 `.guide-row`“左侧标签 + 右侧正文”的编辑式行，以 1px 分隔线分组而非嵌套卡片。
- 断点：`≤1020px` 刊头搜索纵向堆叠、两列网格、行标签列收窄；`≤760px` 首卡改为上下结构、详情行改为纵向、隐藏左侧板块标签、下载按钮整行、主题按钮仅图标；`≤600px` 单列网格。
- 图片使用原生 img（支持管理员配置的图片域名）与 async decoding；有 `variants` 的封面用 `srcset` / `sizes`（首卡与普通卡各有 sizes），旧封面用原图。首页第一张卡片 eager / high priority，其余 lazy；无封面卡片显示深海蓝墨目的地画板。
- 搜索清空后焦点返回输入框；卡片由单一链接提供点击与键盘入口。保留跳过导航链接与焦点轮廓。
- `prefers-reduced-motion: reduce` 下关闭平滑滚动与过渡、卡片位移与图片缩放。

## 已实现的交互约定

- OAuth 页面：`/admin/oauth/consent` 显示客户端名称、精确回调与 scopes，原生表单同意／拒绝；`/admin/oauth` 列出客户端并可撤销。页面 metadata 用 `same-origin` referrer，服务端拒绝缺失或 `null` Origin；登录 returnTo 只允许本站 authorize/consent。
- 搜索：服务端按 `q` 直出首屏结果；输入停顿 250ms 后远端查询，清空或改词取消旧请求，过期响应不回写；查询中、失败（可重新搜索）、无结果分别展示。
- 详情：正文行高 1.85；正文接入轻量防注入 Markdown 渲染器，支持响应式表格（横向拖动容器）、加粗、安全链接（带新窗口指示）与列表；`###` 子章节分化为渐进式披露的折叠抽屉；参考来源空态不展示，超过 3 条时可展开其余；语义锚点带 `scroll-margin-top` 与 `:target` 高亮；提示／警告用左强调框；底部“返回全部攻略”“回到行程顶部”与复制链接。
- 编辑器：按 `day` 匹配行程，缩短已填写行程先确认；`beforeunload` 保护未保存修改；首次保存只更新 URL、不重建编辑器；服务端 `issues` 按字段显示并以 `role="alert"` 通知；`datetime-local` 按本地时间显示、以 UTC ISO 提交。
- 图片上传生成 480/960/1600px WebP `variants`，旧图片无 variants 时用原图。

## 修改后验证

按 `AGENTS.md` 的范围选检查。UI 改动用浏览器走一遍受影响页面（手机 390px + 桌面 1440px，明暗主题）；说明哪些未测（真实设备、读屏）。历次验证记录见 git 历史。
