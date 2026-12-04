"use client";

import type { GuideAttachment } from "@/lib/guides/schema";
import { formatFileSize } from "@/lib/format";
import { replaceAt } from "./draft";

type Props = {
  attachments: GuideAttachment[];
  busy: boolean;
  onChange: (value: GuideAttachment[]) => void;
  onUpload: (file: File) => void;
};

export function AttachmentFields({ attachments, busy, onChange, onUpload }: Props) {
  const set = (index: number, patch: Partial<GuideAttachment>) => onChange(replaceAt(attachments, index, patch));
  return (
    <section className="form-section">
      <div className="section-header">
        <h2>路线轨迹与资料附件 (GPX / PDF)</h2>
        <p>可上传 GPX/KML 路线航迹或 PDF 导览文档供用户在攻略详情页下载。</p>
      </div>
      {attachments.length > 0 && (
        <ul className="attachments-list">
          {attachments.map((att, index) => (
            <li className="attachment-card" key={att.id || index}>
              <div className="attachment-info">
                <div className="attachment-header">
                  <span className={`attachment-badge badge-${att.type}`}>{att.type.toUpperCase()}</span>
                  <span className="attachment-size">{formatFileSize(att.size)}</span>
                </div>
                <label className="attachment-field">
                  附件名称
                  <input
                    type="text"
                    value={att.name}
                    maxLength={200}
                    required
                    disabled={busy}
                    onChange={(event) => set(index, { name: event.target.value })}
                    onBlur={(event) => {
                      if (!event.target.value.trim()) set(index, { name: att.objectKey.split("/").pop() || `attachment.${att.type}` });
                    }}
                    placeholder="例如：秦岭分水岭一日亲子线.gpx"
                  />
                </label>
                <label className="attachment-field">
                  路线与资料说明（选填）
                  <input
                    type="text"
                    value={att.description ?? ""}
                    maxLength={1000}
                    disabled={busy}
                    onChange={(event) => set(index, { description: event.target.value || undefined })}
                    placeholder="例如：适合5岁以上儿童，顺时针行进，拔高350米，需备登山杖"
                  />
                </label>
              </div>
              <button
                className="text-button attachment-remove"
                type="button"
                disabled={busy}
                onClick={() => onChange(attachments.filter((_, inner) => inner !== index))}
              >
                移除附件
              </button>
            </li>
          ))}
        </ul>
      )}
      <label>
        上传新附件（GPX / KML / PDF，单文件不超过 20 MiB）
        <input
          type="file"
          accept=".gpx,.kml,.pdf,application/pdf,application/gpx+xml"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              onUpload(file);
              event.target.value = "";
            }
          }}
        />
      </label>
    </section>
  );
}
