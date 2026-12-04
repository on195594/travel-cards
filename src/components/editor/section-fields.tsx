"use client";

import type { GuideDraftInput } from "@/lib/guides/schema";
import { replaceAt } from "./draft";

type Sections = GuideDraftInput["sections"];

export function SectionFields({ sections, onChange }: { sections: Sections; onChange: (value: Sections) => void }) {
  const set = (index: number, patch: Partial<Sections[number]>) => onChange(replaceAt(sections, index, patch));
  return (
    <section>
      <h2>实用章节</h2>
      {sections.map((section, index) => (
        <fieldset key={index}>
          <div className="form-grid">
            <label>
              类型
              <select value={section.kind} onChange={(event) => set(index, { kind: event.target.value as Sections[number]["kind"] })}>
                <option value="transport">交通</option>
                <option value="stay">住宿</option>
                <option value="food">餐饮</option>
                <option value="budget">预算</option>
                <option value="safety">安全</option>
                <option value="other">其他</option>
              </select>
            </label>
            <label>
              标题
              <input value={section.title} onChange={(event) => set(index, { title: event.target.value })} />
            </label>
            <label className="wide">
              正文
              <textarea value={section.body} onChange={(event) => set(index, { body: event.target.value })} />
            </label>
          </div>
          <button className="text-button" type="button" onClick={() => onChange(sections.filter((_, inner) => inner !== index))}>
            移除章节
          </button>
        </fieldset>
      ))}
      <button className="secondary" type="button" onClick={() => onChange([...sections, { kind: "other", title: "", body: "" }])}>
        添加章节
      </button>
    </section>
  );
}
