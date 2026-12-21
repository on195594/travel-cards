import { memo, type ReactNode } from "react";
import { sectionKindLabels } from "@/lib/guides/navigation";
import type { GuideCandidate, SourceRef } from "@/lib/guides/schema";
import { compareCandidate, type Change } from "./candidate-diff";
import { candidateLabels, type CandidateReview } from "./draft";

type Day = GuideCandidate["itinerary"][number];

function Pair({ before, after }: { before: ReactNode; after: ReactNode }) {
  return (
    <div className="review-pair">
      {before && <div><strong className="review-label">请求时草稿</strong>{before}</div>}
      <div><strong className="review-label">AI 候选</strong>{after || "无"}</div>
    </div>
  );
}

function DayContent({ day }: { day: Day }) {
  return (
    <>
      <strong>{day.title || "未填写标题"}</strong>
      {day.dayIntro && <p>{day.dayIntro}</p>}
      <ol>
        {day.items.map((item, index) => (
          <li key={index}>
            <strong>{item.time && `${item.time} · `}{item.place || "未填写地点"}</strong>
            <p>{item.description}</p>
            {item.tips && <p>提醒：{item.tips}</p>}
          </li>
        ))}
      </ol>
    </>
  );
}

export function SourceDetails({ source, linked }: { source: SourceRef; linked: boolean }) {
  return (
    <details className="review-source">
      <summary>{source.title || "未填写标题"}</summary>
      {linked ? <a href={source.url} target="_blank" rel="noreferrer">{source.url}</a> : source.url}
      <p className="hint">访问时间：{source.accessedAt || "未填写"}</p>
      {source.citedText && <p>引用片段：{source.citedText}</p>}
    </details>
  );
}

type Entry<T> = { change: Change; value: T };

function ListComparison<T>({ title, list, render }: {
  title: string;
  list: { before: Entry<T>[]; after: Entry<T>[] };
  render: (value: T, candidate: boolean) => ReactNode;
}) {
  const { before, after } = list;
  if (!before.length && !after.length) return null;
  const removed = before.filter(item => item.change === "移除").length;
  const added = after.filter(item => item.change === "新增").length;
  const changed = after.filter(item => item.change === "修改").length;
  const changes = [added && `新增 ${added}`, removed && `移除 ${removed}`, changed && `修改 ${changed}`].filter(Boolean);
  function entries(items: Entry<T>[], candidate: boolean) {
    return items.length > 0 && items.map(({ change, value }, index) => (
      <div className="review-entry" key={index}>
        <span className="hint">{index + 1} · {change}</span>
        {render(value, candidate)}
      </div>
    ));
  }
  return (
    <details open={changes.length > 0}>
      <summary>{title} · {changes.join("、") || "未改"}</summary>
      <Pair before={entries(before, false)} after={entries(after, true)} />
    </details>
  );
}

function dayOrder(days: Day[]) {
  return days.map(day => `第 ${day.day} 天 · ${day.title || "未填写标题"}`).join("\n");
}

export const CandidateComparison = memo(function CandidateComparison({ review }: { review: CandidateReview }) {
  const { baseline, candidate } = review;
  const { fresh, fields, days, sections, sources } = compareCandidate(review);
  const removed = days.filter(day => day.change === "移除");
  // Keep both original sequences visible even when the paired day details cannot follow both.
  const sameOrder = baseline.itinerary.length === candidate.itinerary.length
    && baseline.itinerary.every((day, index) => day.day === candidate.itinerary[index].day);
  return (
    <>
      <h3>审核候选：{candidate.title}</h3>
      <p>采纳将整体替换基本信息、逐日行程、专题和来源。链接名称、封面和附件保留。</p>
      {removed.length > 0 && <p className="review-loss">将移除行程：{removed.map(({ day }) => `第 ${day} 天`).join("、")}</p>}
      {!candidate.sources.length && (
        <p className="review-loss">{baseline.sources.length ? `将清空原有的 ${baseline.sources.length} 条来源。` : "未取得联网来源，请人工复核。"}</p>
      )}
      {fresh ? (
        <>
          <p><strong>{candidate.destination} · {candidate.days} 天</strong></p>
          <p className="preline">{candidate.excerpt}</p>
          {((baseline.destination && baseline.destination !== candidate.destination) || baseline.days !== candidate.days) && (
            <p className="hint">请求时：{baseline.destination || "未填写目的地"} · {baseline.days} 天</p>
          )}
        </>
      ) : fields.map(({ key, before, after, changed }) => (
        <details key={key} open={changed}>
          <summary>{candidateLabels[key]} · {changed ? "修改" : "未改"}</summary>
          <Pair before={before || "无"} after={after} />
        </details>
      ))}
      <h4>逐日行程</h4>
      {!fresh && !sameOrder && <Pair before={dayOrder(baseline.itinerary)} after={dayOrder(candidate.itinerary)} />}
      {days.map(({ day, before, after, change }) => (
        <details key={day} open={change !== "未改"}>
          <summary>第 {day} 天 · {change}</summary>
          <Pair before={before && <DayContent day={before} />} after={after && <DayContent day={after} />} />
        </details>
      ))}
      <ListComparison title="专题" list={sections} render={section => (
        <><strong>{sectionKindLabels[section.kind]} · {section.title}</strong><p>{section.body}</p></>
      )} />
      <ListComparison title="来源" list={sources} render={(source, linked) => <SourceDetails source={source} linked={linked} />} />
    </>
  );
});
