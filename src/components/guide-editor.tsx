"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- full navigation lets beforeunload protect unsaved edits */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Guide, GuideAttachment, GuideCandidate, GuideDraftInput, ImageUpload } from "@/lib/guides/schema";
import { AiAssistant } from "./editor/ai-assistant";
import { AttachmentFields } from "./editor/attachment-fields";
import { blankDraft, contentOf, mergeSavedSnapshot, resizeGuideDays } from "./editor/draft";
import { EditorPreview } from "./editor/editor-preview";
import { ItineraryFields } from "./editor/itinerary-fields";
import { isRecord, requestJson } from "./editor/request";
import { SectionFields } from "./editor/section-fields";
import { SourceFields } from "./editor/source-fields";

const subscribeToClient = () => () => {};

function isGuideResponse(value: unknown): value is { guide: Guide } {
  return isRecord(value) && isRecord(value.guide) && typeof value.guide.id === "string";
}

export function GuideEditor({ initialGuide }: { initialGuide?: Guide }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialGuide);
  const [draft, setDraft] = useState<GuideDraftInput>(initialGuide ? contentOf(initialGuide) : blankDraft);
  const [daysInput, setDaysInput] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  // The server cannot know the editor's local timezone during hydration.
  const isClient = useSyncExternalStore(subscribeToClient, () => true, () => false);
  const [busy, setBusy] = useState(false);
  const [freezeEditor, setFreezeEditor] = useState(false);
  const isSubmittingRef = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved ? contentOf(saved) : blankDraft)
    || (daysInput !== null && Number(daysInput) !== draft.days);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);

  useEffect(() => {
    if (message?.kind === "error") messageRef.current?.focus();
  }, [message]);

  function field<K extends keyof GuideDraftInput>(key: K, value: GuideDraftInput[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function setDays(days: number) {
    setDraft(resizeGuideDays(draft, days));
  }

  function beginOperation() {
    if (isSubmittingRef.current) return false;
    isSubmittingRef.current = true;
    setBusy(true);
    setMessage(null);
    return true;
  }

  function finishOperation() {
    isSubmittingRef.current = false;
    setBusy(false);
    setFreezeEditor(false);
  }

  async function operate(task: () => Promise<void>) {
    if (!beginOperation()) return;
    try {
      await task();
    } finally {
      finishOperation();
    }
  }

  // Optimistic revision checks make a retried save or transition safe: a stale write returns 409.
  async function request(url: string, options: RequestInit): Promise<Guide | undefined> {
    const result = await requestJson(url, {
      ...options,
      headers: { "content-type": "application/json" },
    }, isGuideResponse);
    if (result.kind === "ok") return result.data.guide;
    setMessage({ kind: "error", text: result.status === 409
      ? "保存冲突：服务器已有更新。当前表单内容已保留，请另行复制后刷新页面再合并。"
      : result.message });
    return undefined;
  }

  async function saveSnapshot(announce: boolean): Promise<Guide | undefined> {
    const snapshot = draft;
    const previous = saved;
    const body = previous ? { ...snapshot, expectedRevision: previous.revision } : snapshot;
    const guide = await request(previous ? `/api/guides/${previous.id}` : "/api/guides", {
      method: previous ? "PATCH" : "POST",
      body: JSON.stringify(body),
    });
    if (!guide) return undefined;

    setSaved(guide);
    setDraft((current) => mergeSavedSnapshot(current, snapshot, guide));
    if (announce) setMessage({ kind: "success", text: "已保存。" });
    // A route replacement remounts a new editor and loses input entered during the request.
    if (!previous) window.history.replaceState(null, "", `/admin/guides/${guide.id}`);
    return guide;
  }

  async function save(): Promise<Guide | undefined> {
    if (!beginOperation()) return undefined;
    try {
      return await saveSnapshot(true);
    } finally {
      finishOperation();
    }
  }

  async function transition(action: "publish" | "unpublish") {
    if (!beginOperation()) return;
    if (action === "publish") setFreezeEditor(true);
    const applyTransition = async (current: Guide) => {
      const guide = await request(`/api/guides/${current.id}/${action}`, {
        method: "POST",
        body: JSON.stringify({ expectedRevision: current.revision }),
      });
      if (!guide) {
        if (action === "publish") {
          setMessage((previous) => ({ kind: "error", text: `攻略已保存，但发布失败：${previous?.text || "请检查必填项。"}` }));
        }
        return;
      }

      setSaved(guide);
      if (action === "publish") {
        setDraft((currentDraft) => ({ ...currentDraft, slug: guide.slug }));
      }
      setMessage({ kind: "success", text: action === "publish" ? "已发布。" : "已撤回为草稿；表单中的未保存内容仍保留。" });
    };

    try {
      if (action === "publish") {
        const current = await saveSnapshot(false);
        if (current) await applyTransition(current);
      } else if (saved) {
        await applyTransition(saved);
      }
    } finally {
      finishOperation();
    }
  }

  async function uploadAsset<T>(options: {
    file: File | undefined;
    endpoint: string;
    appendFields?: (form: FormData, file: File) => void;
    isSuccess: (value: unknown) => value is T;
    onSuccess: (data: T) => void;
  }) {
    const file = options.file;
    if (!file) return;
    await operate(async () => {
      const form = new FormData();
      form.append("file", file);
      options.appendFields?.(form, file);
      const result = await requestJson(options.endpoint, { method: "POST", body: form }, options.isSuccess, 60_000);
      if (result.kind === "error") {
        setMessage({ kind: "error", text: result.message });
        return;
      }
      options.onSuccess(result.data);
    });
  }

  async function uploadCover(file: File | undefined) {
    await uploadAsset<ImageUpload>({
      file,
      endpoint: "/api/uploads",
      isSuccess: (value): value is ImageUpload => isRecord(value) && typeof value.publicUrl === "string",
      onSuccess: (image) => {
        setDraft((current) => ({
          ...current,
          coverImage: {
            ...image,
            alt: current.coverImage?.alt ?? "",
          },
        }));
        setMessage({ kind: "success", text: "封面图片已上传；保存攻略后生效。" });
      },
    });
  }

  async function uploadAttachmentFile(file: File | undefined) {
    await uploadAsset<{ attachment: GuideAttachment }>({
      file,
      endpoint: "/api/attachments",
      appendFields: (form, target) => form.append("name", target.name),
      isSuccess: (value): value is { attachment: GuideAttachment } => isRecord(value) && isRecord(value.attachment),
      onSuccess: ({ attachment }) => {
        setDraft((current) => ({
          ...current,
          attachments: [...(current.attachments ?? []), attachment],
        }));
        setMessage({ kind: "success", text: "附件已上传；可修改名称与说明，保存攻略后生效。" });
      },
    });
  }

  function adoptCandidate(candidate: GuideCandidate) {
    if (isSubmittingRef.current) return false;
    setDraft((current) => ({ ...current, ...candidate, slug: current.slug, coverImage: current.coverImage }));
    setMessage({ kind: "success", text: "候选内容已复制到编辑器，尚未保存。" });
    return true;
  }

  async function remove() {
    if (!saved || isSubmittingRef.current || !window.confirm("确定删除这篇攻略？此操作无法撤销。") || !beginOperation()) return;
    try {
      const result = await requestJson(`/api/guides/${saved.id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedRevision: saved.revision }),
      }, (value): value is null => value === null);
      if (result.kind === "ok") {
        router.push("/admin/guides");
        return;
      }
      setMessage({ kind: "error", text: result.message });
    } finally {
      finishOperation();
    }
  }

  return (
    <>
      <header className="admin-header">
        <div>
          <a className="back-link" href="/admin/guides">← 攻略列表</a>
          <h1>{saved ? "编辑攻略" : "新建攻略"}</h1>
          {saved && <p><span className={`status ${saved.status}`}>{saved.status === "published" ? "已发布" : "草稿"}</span> · 版本 {saved.revision}</p>}
          {dirty && <p className="hint">有未保存的修改</p>}
        </div>
        <div className="actions">
          <button type="button" disabled={busy} onClick={save}>
            {busy ? "处理中…" : saved?.status === "published" ? "保存并更新公开内容" : "保存攻略"}
          </button>
          {saved?.status === "published" ? (
            <button className="secondary" type="button" disabled={busy} onClick={() => transition("unpublish")}>撤回</button>
          ) : (
            <button className="secondary" type="button" disabled={busy} onClick={() => transition("publish")}>发布攻略</button>
          )}
          {saved && <button className="danger" type="button" disabled={busy} onClick={remove}>删除攻略</button>}
        </div>
      </header>

      {message && <p ref={messageRef} tabIndex={-1} className={`${message.kind} preline`} role={message.kind === "error" ? "alert" : "status"}>{message.text}</p>}

      <div className="editor-layout">
        <form className="panel editor" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <fieldset className="editor-fields" disabled={freezeEditor}>
          <section>
            <h2>基本信息</h2>
            <div className="form-grid">
              <label className="wide">标题<input value={draft.title} onChange={(event) => field("title", event.target.value)} /></label>
              <label>链接名称（Slug）<input value={draft.slug ?? ""} onChange={(event) => field("slug", event.target.value)} placeholder="hangzhou-weekend" /></label>
              <label>目的地<input value={draft.destination} onChange={(event) => field("destination", event.target.value)} /></label>
              <label>天数<input type="number" min="1" max="365" value={daysInput ?? draft.days}
                onChange={(event) => setDaysInput(event.target.value)}
                onBlur={(event) => { setDays(Number(event.target.value)); setDaysInput(null); }}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
              /></label>
              <label className="wide">简介<textarea value={draft.excerpt} onChange={(event) => field("excerpt", event.target.value)} /></label>
            </div>
          </section>

          <AiAssistant
            draft={draft}
            busy={busy}
            operate={operate}
            onError={(text) => setMessage({ kind: "error", text })}
            onAdopt={adoptCandidate}
          />

          <section>
            <h2>封面图片</h2>
            <div className="form-grid">
              <label className="wide">
                上传 JPEG、PNG 或 WebP（最大 10 MiB）
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(event) => {
                    void uploadCover(event.target.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
              {draft.coverImage && (
                <>
                  <p className="wide hint">封面已上传，请填写图片描述后保存。</p>
                  <label className="wide">
                    图片描述（用于无障碍阅读，发布必填）
                    <input
                      value={draft.coverImage.alt}
                      onChange={(event) =>
                        field("coverImage", { ...draft.coverImage!, alt: event.target.value })
                      }
                    />
                  </label>
                </>
              )}
            </div>
          </section>

          <ItineraryFields itinerary={draft.itinerary} onChange={(value) => field("itinerary", value)} />
          <SectionFields sections={draft.sections} onChange={(value) => field("sections", value)} />
          <SourceFields sources={draft.sources} onChange={(value) => field("sources", value)} isClient={isClient} />
          <AttachmentFields
            attachments={draft.attachments ?? []}
            busy={busy}
            onChange={(value) => field("attachments", value)}
            onUpload={(file) => void uploadAttachmentFile(file)}
          />

          <button type="submit" disabled={busy}>
            {saved?.status === "published" ? "保存并更新公开内容" : "保存攻略"}
          </button>
          </fieldset>
        </form>

        <EditorPreview draft={draft} />
      </div>
    </>
  );
}
