"use client";

import { useState } from "react";
import type { GuideAnswer, GuideCandidate, GuideDraftInput, SourceRef } from "@/lib/guides/schema";
import { isRecord, requestJson } from "./request";

type AiResponse = { result: { kind: "clarification"; questions: string[] } | { kind: "candidate"; data: GuideCandidate | GuideAnswer } };

function isAiResponse(value: unknown): value is AiResponse {
  if (!isRecord(value) || !isRecord(value.result)) return false;
  if (value.result.kind === "clarification") return Array.isArray(value.result.questions);
  return value.result.kind === "candidate" && isRecord(value.result.data);
}

function aiContentOf(guide: GuideDraftInput): GuideCandidate {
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

function AiSources({ sources }: { sources: SourceRef[] }) {
  if (!sources.length) return null;
  return (
    <ul>
      {sources.map((source) => (
        <li key={`${source.url}-${source.accessedAt}`}>
          <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
          {" · "}<time dateTime={source.accessedAt}>{new Date(source.accessedAt).toLocaleString("zh-CN")}</time>
          {source.citedText && <p>{source.citedText}</p>}
        </li>
      ))}
    </ul>
  );
}

type Props = {
  draft: GuideDraftInput;
  busy: boolean;
  operate: (task: () => Promise<void>) => Promise<void>;
  onError: (text: string) => void;
  onAdopt: (candidate: GuideCandidate) => boolean;
};

export function AiAssistant({ draft, busy, operate, onError, onAdopt }: Props) {
  const [candidate, setCandidate] = useState<GuideCandidate>();
  const [answer, setAnswer] = useState<GuideAnswer>();
  const [questions, setQuestions] = useState<string[]>([]);
  const [travelTime, setTravelTime] = useState("");
  const [budget, setBudget] = useState("");
  const [travelers, setTravelers] = useState("");
  const [preferences, setPreferences] = useState("");
  const [instruction, setInstruction] = useState("");
  const [question, setQuestion] = useState("");

  function runAi(action: "generate" | "revise" | "answer", body: unknown) {
    return operate(async () => {
      setQuestions([]);
      const result = await requestJson(`/api/ai/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }, isAiResponse, 60_000);
      if (result.kind === "error") {
        onError(result.message);
        return;
      }
      if (result.data.result.kind === "clarification") {
        setQuestions(result.data.result.questions);
        setCandidate(undefined);
        setAnswer(undefined);
        return;
      }
      if (action === "answer") {
        setAnswer(result.data.result.data as GuideAnswer);
        setCandidate(undefined);
      } else {
        setCandidate(result.data.result.data as GuideCandidate);
        setAnswer(undefined);
      }
    });
  }

  return (
    <details className="ai-assistant">
      <summary>AI 旅行助手<span>生成草稿、调整行程与问答</span></summary>
      <p className="hint">AI 只生成候选内容，不会自动保存或发布。</p>
      <div className="form-grid">
        <label>出行日期或季节<input value={travelTime} onChange={(event) => setTravelTime(event.target.value)} /></label>
        <label>预算<input value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
        <label>同行人群<input value={travelers} onChange={(event) => setTravelers(event.target.value)} /></label>
        <label>偏好（逗号分隔）<input value={preferences} onChange={(event) => setPreferences(event.target.value)} /></label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            runAi("generate", {
              destination: draft.destination || undefined,
              days: draft.days,
              travelDateOrSeason: travelTime || undefined,
              budget: budget || undefined,
              travelers: travelers || undefined,
              preferences: preferences.split(/[,，]/).map((value) => value.trim()).filter(Boolean),
            })
          }
        >
          生成候选攻略
        </button>
        <label className="wide">调整要求<textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} /></label>
        <button
          type="button"
          disabled={busy || !instruction.trim()}
          onClick={() => runAi("revise", { existingGuide: aiContentOf(draft), instruction })}
        >
          生成调整候选
        </button>
        <label className="wide">攻略问答<input value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
        <button
          type="button"
          disabled={busy || !question.trim()}
          onClick={() => runAi("answer", { existingGuide: aiContentOf(draft), question })}
        >
          询问 AI
        </button>
      </div>
      {questions.length > 0 && (
        <div role="status">
          <strong>还需要：</strong>
          <ul>{questions.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      )}
      {candidate && (
        <div className="panel">
          <h3>AI 候选：{candidate.title}</h3>
          <p>{candidate.destination} · {candidate.days} 天</p>
          <p>{candidate.excerpt}</p>
          <p>{candidate.sources.length ? `含 ${candidate.sources.length} 个联网来源` : "未取得联网来源，请人工复核"}</p>
          <AiSources sources={candidate.sources} />
          <button type="button" disabled={busy} onClick={() => { if (onAdopt(candidate)) setCandidate(undefined); }}>采纳到编辑器（不保存）</button>
        </div>
      )}
      {answer && (
        <div className="panel">
          <h3>AI 回答</h3>
          <p className="preline">{answer.answer}</p>
          <AiSources sources={answer.sources} />
        </div>
      )}
    </details>
  );
}
