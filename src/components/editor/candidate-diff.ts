import type { GuideCandidate } from "@/lib/guides/schema";
import { hasDayContent, type CandidateReview } from "./draft";

export type Change = "新增" | "移除" | "修改" | "未改";
type Day = GuideCandidate["itinerary"][number];

function dayContent(day: Day) {
  return JSON.stringify([day.title, day.dayIntro ?? "", day.items.map(item =>
    [item.time ?? "", item.place, item.description, item.tips ?? ""])]);
}

function compareDays(before: Day[], after: Day[]) {
  const oldDays = new Map(before.map(day => [day.day, day]));
  const newDays = new Map(after.map(day => [day.day, day]));
  return Array.from(new Set([...newDays.keys(), ...oldDays.keys()]), day => {
    const oldDay = oldDays.get(day);
    const newDay = newDays.get(day);
    const change: Change = !oldDay ? "新增" : !newDay ? "移除"
      : dayContent(oldDay) === dayContent(newDay) ? "未改" : "修改";
    return { day, before: oldDay, after: newDay, change };
  });
}

// Consume exact matches one at a time. Only pair remaining edits when both sides are unique.
function compareList<T>(before: T[], after: T[], identity: (item: T) => string, content: (item: T) => string) {
  function entry(value: T, change: Change) {
    return { value, key: identity(value), content: content(value), change };
  }
  const oldList = before.map(value => entry(value, "移除"));
  const newList = after.map(value => entry(value, "新增"));
  for (const old of oldList) {
    const match = newList.find(next => next.change === "新增" && next.key === old.key && next.content === old.content);
    if (match) old.change = match.change = "未改";
  }
  for (const old of oldList) {
    if (old.change !== "移除") continue;
    const matches = newList.filter(next => next.change === "新增" && next.key === old.key);
    if (matches.length === 1 && !oldList.some(other => other !== old && other.change === "移除" && other.key === old.key)) {
      old.change = matches[0].change = "修改";
    }
  }
  return { before: oldList, after: newList };
}

export function compareCandidate({ baseline, candidate }: CandidateReview) {
  const fields = (["title", "destination", "excerpt", "days"] as const).map(key => ({
    key, before: baseline[key], after: candidate[key], changed: baseline[key] !== candidate[key],
  }));
  const fresh = !baseline.title && !baseline.excerpt && !baseline.sections.length
    && !baseline.sources.length && !baseline.itinerary.some(hasDayContent);
  const days = compareDays(fresh ? [] : baseline.itinerary, candidate.itinerary);
  const sections = compareList(baseline.sections, candidate.sections,
    section => JSON.stringify([section.kind, section.title]), section => section.body);
  const sources = compareList(baseline.sources, candidate.sources,
    source => source.url, source => JSON.stringify([source.title, source.citedText ?? ""]));
  return { fresh, fields, days, sections, sources };
}
