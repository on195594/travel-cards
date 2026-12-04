import type { Guide, GuideDraftInput } from "@/lib/guides/schema";

export const blankDraft: GuideDraftInput = {
  title: "",
  destination: "",
  excerpt: "",
  days: 1,
  itinerary: [{ day: 1, title: "", items: [{ place: "", description: "" }] }],
  sections: [],
  sources: [],
  attachments: [],
};

export function contentOf(guide: Guide): GuideDraftInput {
  return {
    title: guide.title,
    slug: guide.slug,
    destination: guide.destination,
    excerpt: guide.excerpt,
    days: guide.days,
    coverImage: guide.coverImage,
    itinerary: guide.itinerary,
    sections: guide.sections,
    sources: guide.sources,
    attachments: guide.attachments ?? [],
  };
}

export function replaceAt<T>(list: T[], index: number, patch: Partial<T>): T[] {
  return list.map((entry, inner) => inner === index ? { ...entry, ...patch } : entry);
}

export function resizeGuideDays(current: GuideDraftInput, days: number): GuideDraftInput {
  if (!Number.isInteger(days) || days < 1 || days > 365 || days === current.days) return current;
  const removesContent = current.itinerary.some((day) => day.day > days && (
    day.title.trim() || day.items.some((item) => Object.values(item).some((value) => value?.trim()))));
  if (removesContent && !window.confirm(`缩短为 ${days} 天会删除第 ${days + 1} 天及之后已填写的行程，确定继续？`)) return current;
  const byDay = new Map(current.itinerary.map((day) => [day.day, day]));
  return {
    ...current,
    days,
    itinerary: Array.from({ length: days }, (_, index) => byDay.get(index + 1)
      ?? { day: index + 1, title: "", items: [{ place: "", description: "" }] }),
  };
}

// Fields edited while a save was in flight keep the newer local value.
export function mergeSavedSnapshot(current: GuideDraftInput, sent: GuideDraftInput, saved: Guide): GuideDraftInput {
  const merged = contentOf(saved);
  for (const key of new Set([...Object.keys(sent), ...Object.keys(current)]) as Set<keyof GuideDraftInput>) {
    if (JSON.stringify(current[key]) !== JSON.stringify(sent[key])) {
      (merged as Record<string, unknown>)[key] = current[key];
    }
  }
  return merged;
}

export function localDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function utcDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}
