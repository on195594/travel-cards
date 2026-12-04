# 前端视觉系统

公开页面和管理后台共用“暖岩图志（Terracotta Atlas）”视觉系统，不另起一套 token 或组件。样式值以 `src/app/globals.css`（token、基础与共用组件）为准，详情页专属样式在 `src/app/guides/[slug]/guide.css`，后台在 `src/app/admin/admin.css`，产品行为见 [SPEC](../SPEC.md)。

## 入口

- 首页：`src/app/page.tsx`，配合 `GuideSearch`、`GuideCard`。
- 详情页：`src/app/guides/[slug]/page.tsx`。
- 管理后台：`src/app/admin/`，编辑器是 `GuideEditor`；后台的 `SiteHeader` 带 `hardNav`，这样在编辑器里点品牌返回时，也会触发离开保护。
- 共享组件：`SiteHeader`（含 `ThemeToggle`）、`SiteFooter`、`AtlasGridArt`（详情刊头的装饰性网格，`aria-hidden`）。
- 主题：`src/app/layout.tsx` 读写 `localStorage` 键 `travel-cards-theme`，结果写到 `html[data-theme]`。

## 视觉方向

画廊目录与纸本路书的感觉（参考 component.gallery）：暖纸色底，1px 发丝线把页面划成格子——顶栏、刊头、列表和页脚共用容器两侧的竖线，攻略卡片是格子里的单元；详情页由浓缩咖啡色刊头托起画框式封面；只用一种赭陶色承担焦点和主操作。不用冷灰蓝，也不用暗底霓虹。

| Token | 用途 |
| --- | --- |
| `--ink` / `--ink-secondary` / `--muted` | 主要文字 / 正文 / 摘要与说明 |
| `--bg` / `--surface` / `--surface-subtle` | 页面背景 / 卡片与输入框 / 表头与弱分组 |
| `--border` | 1px 分隔线与卡片格线 |
| `--grid-line` | 首页刊头渐隐的方格纸 |
| `--accent` / `--accent-hover` | 唯一的强调色（赭陶）：主按钮、焦点、天数 |
| `--canvas-dark*` | 详情刊头和无封面画板 |

- 字体：正文用 `--font-sans`；展示标题、`h2`、卡片标题、日程标题和品牌字标用 `--font-serif`（系统宋体，缺失时回退衬线或黑体）。不加载远程字体，数字用 `tabular-nums`。
- 字号只有三档：`--text-lg`（标题、天数）、`--text-md`（正文、表单、按钮）、`--text-sm`（导航、元信息、提示）。展示标题 `.display-title`、后台 `h1` 和品牌字标例外。
- 容器最宽 1200px，正文段落最长 65ch；按钮最小高度 44px。过渡统一用 `--ease`，时长 160–200ms。
- 不用眉标、装饰徽章或胶囊标签，元信息用纯文字层级表达；只有状态格使用语义化的 `.status`。

## 布局

- 首页：吸顶顶栏下是居中刊头（方格纸背景上的衬线大标题、说明、搜索框、目的地滑轨）。攻略列表是发丝线格子，悬停时单元格变圆角并以墨色描边；攻略 ≥3 篇时，第一张卡片横跨整行，其余三列排布。
- 详情页：浓缩咖啡色刊头放标题、元信息、简介和唯一的主按钮“复制公开链接”；封面放在贴合图片比例的画框里；下面是吸顶目录，正文用“左侧标签 + 右侧正文”的行，靠分隔线分组，不嵌套卡片。
- 断点：1020px 降为两列；760px 时首卡与详情行改为纵向排列；600px 降为单列。
- 图片：有 `variants` 时用 `srcset`；首页首张卡片的图片立即加载，其余懒加载。
- 无障碍：保留跳过导航链接和焦点轮廓；每张卡片只有一个链接入口；尊重 `prefers-reduced-motion`。

## 改完检查

在手机（390px）和桌面（1440px）宽度、明暗两种主题下，把受影响的页面看一遍。
