import { expect, it } from "vitest";
import { getDayDisplayTitle, sectionNavigation } from "@/lib/guides/navigation";

it("removes day prefixes from subtitles without repeating a bare day number", () => {
  for (const title of ["Day 1：西湖", "D1 西湖", "第 1 天 · 西湖", "西湖"]) {
    expect(getDayDisplayTitle(title, 1)).toBe("西湖");
  }
  expect(getDayDisplayTitle("Day 2: 返程", 2)).toBe("返程");
  expect(getDayDisplayTitle("第 1 天", 1)).toBe("");
});

it("keeps unique section anchors and numbers repeated kinds in reading order", () => {
  const sections = sectionNavigation([
    { kind: "other", title: "入园", body: "预约" },
    { kind: "transport", title: "到达", body: "地铁" },
    { kind: "other", title: "离园", body: "班车" },
  ]);
  expect(sections.map(({ id, label, section }) => [id, label, section.title])).toEqual([
    ["section-other-1", "入园", "入园"],
    ["section-transport", "交通出行", "到达"],
    ["section-other-2", "离园", "离园"],
  ]);
});
