"use client";

import { useRef, useState } from "react";
import type { AiResult } from "@/lib/ai/schemas";
import type { GuideAnswer, GuideCandidate, GuideDraftInput } from "@/lib/guides/schema";
import { MarkdownContent } from "../markdown-content";
import { CandidateComparison, SourceDetails } from "./candidate-comparison";
import { aiContentOf, candidateConflicts, candidateLabels, type CandidateReview } from "./draft";
import { requestJson } from "./request";

type AssistantResult =
  | Extract<AiResult<never>, { kind: "clarification" }>
  | { kind: "error"; message: string }
  | { kind: "answer"; answer: GuideAnswer }
  | { kind: "review"; review: CandidateReview };

type Props = {
  draft: GuideDraftInput;
  daysInput: string | null;
  commitDays: () => GuideDraftInput | undefined;
  busy: boolean;
  operate: (task: () => Promise<void>) => Promise<void>;
  onAdopt: (review: CandidateReview) => boolean;
};

export function AiAssistant({ draft, daysInput, commitDays, busy, operate, onAdopt }: Props) {
  const summaryRef = useRef<HTMLElement>(null);
  const [result, setResult] = useState<AssistantResult>();
  const review = result?.kind === "review" ? result.review : undefined;
  const conflicts = review ? candidateConflicts(review.baseline, draft, daysInput) : [];
  const [travelTime, setTravelTime] = useState("");
  const [budget, setBudget] = useState("");
  const [travelers, setTravelers] = useState("");
  const [preferences, setPreferences] = useState("");
  const [instruction, setInstruction] = useState("");
  const [question, setQuestion] = useState("");

  function closeReview() {
    setResult(undefined);
    summaryRef.current?.focus();
  }

  function runAi(action: "generate" | "revise" | "answer", body: object) {
    const current = commitDays();
    if (!current) return;
    const baseline = aiContentOf(current);
    return operate(async () => {
      setResult(undefined);
      const response = await requestJson<{ result: AiResult<GuideCandidate | GuideAnswer> }>(`/api/ai/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "generate"
          ? { destination: baseline.destination || undefined, days: baseline.days, ...body }
          : { existingGuide: baseline, ...body }),
      }, 60_000);
      if (response.kind === "error") {
        setResult(response);
        return;
      }
      const { result } = response.data;
      if (result.kind === "clarification") setResult(result);
      else if ("answer" in result.data) setResult({ kind: "answer", answer: result.data });
      else setResult({ kind: "review", review: { baseline, candidate: result.data } });
    });
  }

  return (
    <details className="ai-assistant">
      <summary ref={summaryRef}>AI 旅行助手<span>生成草稿、调整行程与问答</span></summary>
      <p className="hint">AI 只生成候选内容，不会自动保存或发布。</p>
      <div className="form-grid" onMouseDown={event => {
        // Let the click settle pending days once, so cancelling the resize also cancels the request.
        if (daysInput !== null && event.target instanceof HTMLButtonElement) event.preventDefault();
      }}>
        <label>出行日期或季节<input value={travelTime} onChange={(event) => setTravelTime(event.target.value)} /></label>
        <label>预算<input value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
        <label>同行人群<input value={travelers} onChange={(event) => setTravelers(event.target.value)} /></label>
        <label>偏好（逗号分隔）<input value={preferences} onChange={(event) => setPreferences(event.target.value)} /></label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            runAi("generate", {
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
          onClick={() => runAi("revise", { instruction })}
        >
          生成调整候选
        </button>
        <label className="wide">攻略问答<input value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
        <button
          type="button"
          disabled={busy || !question.trim()}
          onClick={() => runAi("answer", { question })}
        >
          询问 AI
        </button>
      </div>
      {result?.kind === "error" && <p className="error preline" role="alert">{result.message}</p>}
      {result?.kind === "clarification" && (
        <div role="status">
          <strong>还需要：</strong>
          <ul>{result.questions.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </div>
      )}
      {review && (
        <div className="ai-result">
          <CandidateComparison review={review} />
          {conflicts.length > 0 && (
            <p className="error" role="status">
              请求后已修改{conflicts.map(key => candidateLabels[key]).join("、")}，不能覆盖当前稿。请基于当前内容重新生成。
            </p>
          )}
          <div className="actions">
            <button type="button" disabled={busy || conflicts.length > 0}
              onClick={() => { if (onAdopt(review)) closeReview(); }}>
              采纳到编辑器（不保存）
            </button>
            <button type="button" className="secondary" onClick={closeReview}>放弃候选</button>
          </div>
        </div>
      )}
      {result?.kind === "answer" && (
        <div className="ai-result">
          <h3>AI 回答</h3>
          <MarkdownContent content={result.answer.answer} links="text" />
          {result.answer.sources.length > 0 && <h4>参考来源</h4>}
          {result.answer.sources.map((source, index) => <SourceDetails key={index} source={source} linked />)}
        </div>
      )}
    </details>
  );
}
