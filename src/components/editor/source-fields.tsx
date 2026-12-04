"use client";

import type { SourceRef } from "@/lib/guides/schema";
import { localDateTime, replaceAt, utcDateTime } from "./draft";

type Props = {
  sources: SourceRef[];
  onChange: (value: SourceRef[]) => void;
  // The server cannot know the editor's local timezone during hydration.
  isClient: boolean;
};

export function SourceFields({ sources, onChange, isClient }: Props) {
  const set = (index: number, patch: Partial<SourceRef>) => onChange(replaceAt(sources, index, patch));
  return (
    <section>
      <h2>来源</h2>
      {sources.map((source, index) => (
        <fieldset key={index}>
          <div className="form-grid">
            <label>
              标题
              <input value={source.title} onChange={(event) => set(index, { title: event.target.value })} />
            </label>
            <label>
              URL
              <input type="url" value={source.url} onChange={(event) => set(index, { url: event.target.value })} />
            </label>
            <label>
              访问时间
              <input
                type="datetime-local"
                disabled={!isClient}
                value={isClient ? localDateTime(source.accessedAt) : ""}
                onChange={(event) => set(index, { accessedAt: utcDateTime(event.target.value) })}
              />
            </label>
            <label className="wide">
              引用内容
              <textarea value={source.citedText ?? ""} onChange={(event) => set(index, { citedText: event.target.value })} />
            </label>
          </div>
          <button className="text-button" type="button" onClick={() => onChange(sources.filter((_, inner) => inner !== index))}>
            移除来源
          </button>
        </fieldset>
      ))}
      <button className="secondary" type="button" onClick={() => onChange([...sources, { title: "", url: "", accessedAt: new Date().toISOString() }])}>
        添加来源
      </button>
    </section>
  );
}
