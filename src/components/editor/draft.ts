import { guideContent, type Guide, type GuideCandidate, type GuideDraftInput } from "@/lib/guides/schema";

export { guideContent as contentOf };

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

// Editor updates are immutable, so this projection also freezes the request baseline in time.
export function aiContentOf(guide: GuideDraftInput): GuideCandidate {
  return {
    title: guide.title,
    destination: guide.destination,
    excerpt: guide.excerpt,
    days: guide.days,
    itinerary: guide.itinerary,
    sections: guide.sections,
    sources: guide.sources,
  };
}

export type CandidateReview = { baseline: GuideCandidate; candidate: GuideCandidate };

export const candidateLabels = {
  title: "标题", destination: "目的地", excerpt: "简介", days: "天数",
  itinerary: "逐日行程", sections: "专题", sources: "来源",
} satisfies Record<keyof GuideCandidate, string>;

export function candidateConflicts(baseline: GuideCandidate, draft: GuideDraftInput, daysInput: string | null) {
  const current = aiContentOf(draft);
  const fields = Object.keys(current) as (keyof GuideCandidate)[];
  return fields.filter(key =>
    (key === "days" && daysInput !== null && Number(daysInput) !== draft.days)
    || (baseline[key] !== current[key] && JSON.stringify(baseline[key]) !== JSON.stringify(current[key]))
  );
}

export function adoptCandidate(review: CandidateReview, draft: GuideDraftInput, daysInput: string | null) {
  if (candidateConflicts(review.baseline, draft, daysInput).length) return;
  return { ...draft, ...review.candidate };
}

export function replaceAt<T>(list: T[], index: number, patch: Partial<T>): T[] {
  return list.map((entry, inner) => inner === index ? { ...entry, ...patch } : entry);
}

export function hasDayContent(day: GuideCandidate["itinerary"][number]) {
  return Boolean(day.title.trim() || day.dayIntro?.trim()
    || day.items.some(item => Object.values(item).some(value => value?.trim())));
}

export function resizeGuideDays(current: GuideDraftInput, days: number): GuideDraftInput {
  if (!Number.isInteger(days) || days < 1 || days > 365 || days === current.days) return current;
  const removesContent = current.itinerary.some(day => day.day > days && hasDayContent(day));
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
  const merged = guideContent(saved);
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
