import type { Guide } from "./schema";

export const sectionKindLabels: Record<string, string> = {
  transport: "交通出行",
  stay: "住宿推荐",
  food: "餐饮美食",
  budget: "费用预算",
  safety: "安全防范",
  other: "实用建议",
};

export function sectionNavigation(sections: Guide["sections"]) {
  const counts = new Map<string, number>();
  for (const { kind } of sections) counts.set(kind, (counts.get(kind) ?? 0) + 1);

  const seen = new Map<string, number>();
  return sections.map(section => {
    const { kind, title } = section;
    const kindLabel = sectionKindLabels[kind] ?? sectionKindLabels.other;
    const index = (seen.get(kind) ?? 0) + 1;
    seen.set(kind, index);
    const unique = counts.get(kind) === 1;
    return {
      section, kindLabel,
      id: unique ? `section-${kind}` : `section-${kind}-${index}`,
      label: unique ? kindLabel : title || kindLabel,
    };
  });
}

export function getDayDisplayTitle(title: string | undefined | null, dayNum: number): string {
  if (!title) return "";
  return title
    .replace(new RegExp(`^(?:Day\\s*${dayNum}|D\\s*${dayNum}|第\\s*${dayNum}\\s*天)[：:·\\s-]*`, "i"), "")
    .trim();
}
