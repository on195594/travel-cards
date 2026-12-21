import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownContent } from "@/components/markdown-content";

describe("MarkdownContent renderer", () => {
  it("renders tables properly into HTML table with wrapper", () => {
    const markdown = `
| 费用类别 | 消费明细 | 人均预估 |
| :--- | :--- | ---: |
| **自驾** | 油费过路费 | ¥150 |
| **门票** | [南宫山景区](https://example.com/ticket) | ¥0 |
`.trim();

    const html = renderToString(<MarkdownContent content={markdown} />);
    expect(html).toContain('<div class="table-wrapper">');
    expect(html).toContain('<table class="markdown-table">');
    expect(html).toContain(">费用类别</th>");
    expect(html).toContain("<strong>自驾</strong>");
    expect(html).toContain('<a class="inline-link" href="https://example.com/ticket" target="_blank" rel="noopener noreferrer">');
    expect(html).toContain(">南宫山景区<span aria-hidden=\"true\"");
  });

  it("splits H3 sub-headings into collapsible sub-sections", () => {
    const markdown = `
前言介绍

### 1. 自驾导航规范
自驾详细说明

### 2. 核心航点汇总
| 航点 | 坐标 |
| --- | --- |
| WP1 | 34.0, 108.9 |
`.trim();

    const html = renderToString(<MarkdownContent content={markdown} />);
    expect(html).toContain("<details class=\"sub-section-accordion\" open=\"\"");
    expect(html.match(/<details[^>]* open=""/g)).toHaveLength(1);
    expect(html).toContain("自驾导航规范");
    expect(html).toContain("核心航点汇总");
    expect(html).toContain("<table class=\"markdown-table\">");
  });

  it("sanitizes unsafe links and escapes raw script tags", () => {
    const malicious = `
[危险链接](javascript:alert(1))
<script>alert("xss")</script>
[正常链接](https://safe.example.com)
`.trim();

    const html = renderToString(<MarkdownContent content={malicious} />);
    // javascript: link must NOT be rendered as <a href="javascript:">
    expect(html).not.toContain('href="javascript:');
    // Raw script tag must be HTML-escaped by React
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert");
    // Safe link is preserved
    expect(html).toContain('href="https://safe.example.com"');
  });

  it("renders answer formatting without activating model links in any block or nested bold text", () => {
    const link = "[售票](https://example.org/ticket)";
    const answer = `普通回答 <script>bad()</script>\n## ${link}\n- **${link}**\n\n| ${link} | 金额 |\n| --- | --- |\n| ${link} | ¥20 |`;
    const html = renderToString(<MarkdownContent content={answer} links="text" />);
    expect(html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
    expect(html).toContain("<ul");
    expect(html).toContain("<table");
    expect(html.match(/https:\/\/example.org\/ticket/g)).toHaveLength(4);
    expect(html).not.toContain("href=");
  });

  it("handles unordered and ordered lists", () => {
    const markdown = `
- 重点 1: **严防失温**
- 重点 2: 保持通讯

1. 步骤一: 下载轨迹
2. 步骤二: 检查装备
`.trim();

    const html = renderToString(<MarkdownContent content={markdown} />);
    expect(html).toContain('<ul class="markdown-ul">');
    expect(html).toContain("<strong>严防失温</strong>");
    expect(html).toContain('<ol class="markdown-ol">');
    expect(html).toContain("下载轨迹");
  });

  it("safely handles malformed tables and single-pipe lines without dropping content or looping infinitely", () => {
    const malformed = `
| 孤立竖线行
| 表头一 | 表头二 |
| --- |
| 内容一 |
####
普通正文
`.trim();

    const html = renderToString(<MarkdownContent content={malformed} />);
    expect(html).toContain("孤立竖线行");
    expect(html).toContain("表头一");
    expect(html).toContain("普通正文");
  });

  it("renders GFM rows without outer pipes, preserving escaped pipes and column alignment", () => {
    const html = renderToString(<MarkdownContent content={String.raw`## 方案比较
路线 | 里程
:-- | --:
东线\|西线 | 12 km | 忽略
`} />);
    expect(html).toContain('<summary class="sub-section-summary">');
    expect(html).toContain('<td style="text-align:left">东线|西线</td>');
    expect(html).toContain('<td style="text-align:right">12 km</td>');
    expect(html).not.toContain("忽略");
  });

  it("keeps hyphen placeholders inside the table and stops before a block quote", () => {
    const body = "| 日期 | 住宿 |\n| --- | --- |\n| D1 | 客栈 |\n| - | - |\n| D2 | 旅馆 |\n> 出发前复核。";
    const html = renderToString(<MarkdownContent content={body} />);
    expect(html.match(/<table\b/g)).toHaveLength(1);
    expect(html.match(/<tr>/g)).toHaveLength(4);
    expect(html).toContain('<td style="text-align:left">-</td>');
    expect(html.indexOf("出发前复核")).toBeGreaterThan(html.indexOf("</table>"));
    expect(renderToString(<MarkdownContent content={"方案 A\\|B\n---"} />)).not.toContain("<table");
  });

  it("shows child headings inside their parent disclosure instead of opening an empty panel", () => {
    const body = "## 住宿分区\n### 城区\n酒店 A\n### 景区口\n民宿 B\n## 交通\n班车";
    const html = renderToString(<MarkdownContent content={body} />);
    expect(html.match(/<details\b/g)).toHaveLength(2);
    const first = html.slice(0, html.indexOf("</details>"));
    expect(first).toContain('open=""');
    expect(first).toContain("城区</h4>");
    expect(first).toContain("民宿 B");
  });

  it("pads table rows when row has fewer columns than header", () => {
    const markdown = `
| 类别 | 项目 | 金额 |
| --- | --- | --- |
| 交通 | 地铁 |
`.trim();

    const html = renderToString(<MarkdownContent content={markdown} />);
    expect(html).toContain("<table class=\"markdown-table\">");
    expect(html).toContain("<td style=\"text-align:left\">交通</td>");
    expect(html).toContain("<td style=\"text-align:left\">地铁</td>");
    expect(html).toContain("<td style=\"text-align:left\"></td>");
  });
});
