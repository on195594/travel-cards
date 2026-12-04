/* eslint-disable @next/next/no-img-element -- preview supports the configured R2/custom domain */
import type { GuideDraftInput } from "@/lib/guides/schema";

export function EditorPreview({ draft }: { draft: GuideDraftInput }) {
  const attachments = draft.attachments ?? [];
  return (
    <aside className="panel preview" aria-labelledby="preview-title">
      <h2 id="preview-title">{draft.title || "未命名攻略"}</h2>
      <p className="preview-meta">{draft.destination || "目的地"} · {draft.days} 天</p>
      {draft.coverImage?.publicUrl && (
        <img src={draft.coverImage.publicUrl} alt={draft.coverImage.alt || "封面预览（尚未填写替代文本）"} />
      )}
      <p>{draft.excerpt || "攻略简介会显示在这里。"}</p>
      {draft.itinerary.map((day) => (
        <div key={day.day}>
          <h3>第 {day.day} 天 · {day.title || "未填写"}</h3>
          <ul>
            {day.items.map((item, index) => (
              <li key={index}>
                {item.time && `${item.time} · `}
                {item.place || "未填写地点"}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {attachments.length > 0 && (
        <div>
          <h3>路线与资料附件 ({attachments.length})</h3>
          <ul>
            {attachments.map((att, index) => (
              <li key={att.id || index}>
                [{att.type.toUpperCase()}] {att.name || "未命名附件"}
                {att.description ? ` · ${att.description}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
