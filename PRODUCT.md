# Product

## Platform

web

## Users

- 旅行读者：不用登录，就能查找、阅读中文攻略，并通过公开链接分享。
- 单一管理员：维护攻略、管理发布状态、删除内容。
- 管理员授权的外部 AI 客户端：代表管理员制作、修改并直接发布攻略。首个目标是 Gemini 网页与手机 App，也希望兼容 Codex 等主流客户端。

## Product Purpose

Travel Cards 是人和 AI 一起维护的中文旅行攻略工作台，把对话里零散的建议整理成结构化、可修改、可分享的逐日行程，并讲清楚谁能做什么、信息从哪里来。

成功标准：读者能找到并读懂攻略；管理员和获授权的 AI 都在更新同一份内容。

## Positioning

一篇 Guide 同时就是攻略、列表卡片和公开详情页，不另建 Card 模型。内置 Gemini 只提供候选，由管理员采纳；外部 AI 经授权后可以直接执行内容操作。两条路径共用同一套攻略业务规则。

## Product Principles

1. 一份攻略，多种入口：人和 AI 修改的是同一份 Guide。
2. 按能力授权：能制作、发布，不代表能删除或管理系统。外部 AI 不能删除、撤回或改配置；删除能力只有管理员和受信任的自动化 Token 才有。
3. 区分建议与执行：内置助手只给候选，需要采纳；外部 AI 获得授权后可以执行，但仍须遵守客户端自身的写入确认。
4. 可追溯：服务端校验输入，revision 冲突保护和操作审计不能被绕过，来源附在内容上。
5. 按任务组织信息：管理员先看清会替换什么，读者既能纵览全程，也能查具体一天。界面取舍以能否完成任务为准，不为展示变化制造另一份攻略。

## Brand Commitments

沿用 Travel Cards／旅行卡片的名称，界面和内容都用中文。视觉系统采用“暖岩图志（Terracotta Atlas）”，详见 [docs/frontend.md](./docs/frontend.md)。没有宣传口号。

## References

契约见 [SPEC](./SPEC.md)，运行状态见 [README](./README.md)，接入进展见[接入路线图](./docs/roadmaps/ai-client-integration.md)，界面演进见[自适应界面方案](./docs/roadmaps/adaptive-ui.md)。
