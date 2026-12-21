import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MarkdownContent } from "@/components/markdown-content";

function render(content: string) {
  return renderToStaticMarkup(<MarkdownContent content={content} />);
}

it("renders public links safely and treats scripts and unsafe URLs as text", () => {
  const html = render('[危险](javascript:alert(1))\n<script>bad()</script>\n[购票](https://example.org/ticket)');
  expect(html).not.toContain('href="javascript:');
  expect(html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
  expect(html).toContain('href="https://example.org/ticket" target="_blank" rel="noopener noreferrer"');
});

it("preserves formatting but never activates model links, including inside bold text", () => {
  const link = "[售票](https://example.org/ticket)";
  const answer = `普通回答 <script>bad()</script>\n## ${link}\n- **${link}**\n\n| ${link} | 金额 |\n| --- | --- |\n| ${link} | ¥20 |`;
  const html = renderToStaticMarkup(<MarkdownContent content={answer} links="text" />);
  expect(html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
  expect(html).toContain("<strong>");
  expect(html).toContain("<table");
  expect(html.match(/https:\/\/example.org\/ticket/g)).toHaveLength(4);
  expect(html).not.toContain("href=");
});

it("switches between adjacent list kinds and preserves nested items", () => {
  const html = render("- **装备**\n  * 雨衣\n1. 下载轨迹\n2. 检查装备\n- 出发");
  expect(html.match(/<[ou]l\b/g)).toEqual(["<ul", "<ol", "<ul"]);
  expect(html).toContain("<strong>装备</strong>");
  expect(html).toContain('nested-li">雨衣');
  expect(html).toContain("下载轨迹");
});

it("keeps introductory text visible and opens only the first named group", () => {
  const html = render("前言\n### 自驾\n注意事项\n### 航点\n| 地点 | 坐标 |\n| --- | --- |\n| 西湖 | 30, 120 |");
  const [intro, first, second] = html.split("<details");
  expect(intro).toContain("前言");
  expect(first).toContain('open=""');
  expect(first).toContain("自驾");
  expect(second).not.toContain('open=""');
  expect(second).toMatch(/航点.*<table/);
});

it("keeps child headings inside the parent disclosure", () => {
  const html = render("## 住宿分区\n### 城区\n酒店 A\n### 景区口\n民宿 B\n## 交通\n班车");
  expect(html.match(/<details\b/g)).toHaveLength(2);
  expect(html.split("</details>")[0]).toMatch(/城区<\/h4>.*民宿 B/);
});

it("preserves table formatting, empty cells and the boundary before a block quote", () => {
  const html = render(`| 日期 | 住宿 |
| --- | --- |
| **D1** | [客栈](https://example.org/stay) |
| - | - |
| D2 |
> 出发前复核。`);
  expect(html).toContain('class="table-wrapper"');
  expect(html).toContain("住宿</th>");
  expect(html).toContain("<strong>D1</strong>");
  expect(html).toContain('href="https://example.org/stay"');
  expect(html.match(/<tr>/g)).toHaveLength(4);
  expect(html).toContain('<td style="text-align:left">-</td>');
  expect(html).toContain('<td style="text-align:left"></td>');
  expect(html.indexOf("出发前复核")).toBeGreaterThan(html.indexOf("</table>"));
});

it("handles escaped pipes and alignment without outer pipes and ignores extra cells", () => {
  const html = render(String.raw`路线 | 里程
:-- | --:
东线\|西线 | 12 km | 忽略`);
  expect(html).toContain('<td style="text-align:left">东线|西线</td>');
  expect(html).toContain('<td style="text-align:right">12 km</td>');
  expect(html).not.toContain("忽略");
  expect(render("方案 A\\|B\n---")).not.toContain("<table");
});

it("keeps malformed table rows and advances past unsupported block markers", () => {
  const html = render("| 孤立竖线行\n| 表头一 | 表头二 |\n| --- |\n| 内容一 |\n####\n普通正文");
  expect(html).not.toContain("<table");
  expect(html).toMatch(/孤立竖线行.*表头一.*内容一.*####.*普通正文/);
});
