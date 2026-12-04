import { expect, it } from "vitest";
import { normalizeTypography } from "@/lib/guides/typography";

it("keeps URLs in prose, autolinks and reference definitions without swallowing later prose", () => {
  const url = "https://example.test/航点(东)➔B";
  expect(normalizeTypography(`➔ ${url} 或 <${url}>⮂`)).toBe(`→ ${url} 或 <${url}>↔`);
  expect(normalizeTypography('[路线➔]: <离线 备查/东➔西> "提示⮂"')).toBe('[路线→]: <离线 备查/东➔西> "提示↔"');
  expect(normalizeTypography("[注](<30分钟) ➔ 终点")).toBe("[注](<30分钟) → 终点");
});

it("normalizes prose and link labels but not Markdown destinations", () => {
  const url = "https://maps.example/(秦岭)➔山口?q=⮂";
  const text = `⮂⇄⇌⟷  \r\n\r\n \r\n[➔➜➝➞⟶⟹](${url})➔[返程⮂](<路线➞(北)>)\t`;
  const expected = `↔↔↔↔\n\n[→→→→→→](${url})→[返程↔](<路线➞(北)>)`;
  expect(normalizeTypography(text)).toBe(expected);
  expect(normalizeTypography(expected)).toBe(expected);
});
