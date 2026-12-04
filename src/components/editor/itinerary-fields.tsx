"use client";

import type { GuideDraftInput } from "@/lib/guides/schema";
import { replaceAt } from "./draft";

type Itinerary = GuideDraftInput["itinerary"];
type ItemKey = "time" | "place" | "description" | "tips";

export function ItineraryFields({ itinerary, onChange }: { itinerary: Itinerary; onChange: (value: Itinerary) => void }) {
  const setItems = (dayIndex: number, items: Itinerary[number]["items"]) => onChange(replaceAt(itinerary, dayIndex, { items }));
  const setItem = (dayIndex: number, itemIndex: number, key: ItemKey, value: string) =>
    setItems(dayIndex, replaceAt(itinerary[dayIndex].items, itemIndex, { [key]: value }));

  return (
    <section>
      <h2>逐日行程</h2>
      {itinerary.map((day, dayIndex) => (
        <fieldset key={day.day}>
          <legend>第 {day.day} 天</legend>
          <label>
            当日标题
            <input value={day.title} onChange={(event) => onChange(replaceAt(itinerary, dayIndex, { title: event.target.value }))} />
          </label>
          {day.items.map((item, itemIndex) => (
            <div className="item-grid" key={itemIndex}>
              <label>
                时间
                <input value={item.time ?? ""} onChange={(event) => setItem(dayIndex, itemIndex, "time", event.target.value)} />
              </label>
              <label>
                地点
                <input value={item.place} onChange={(event) => setItem(dayIndex, itemIndex, "place", event.target.value)} />
              </label>
              <label className="wide">
                说明
                <textarea value={item.description} onChange={(event) => setItem(dayIndex, itemIndex, "description", event.target.value)} />
              </label>
              <label className="wide">
                提示
                <input value={item.tips ?? ""} onChange={(event) => setItem(dayIndex, itemIndex, "tips", event.target.value)} />
              </label>
              {day.items.length > 1 && (
                <button className="text-button" type="button" onClick={() => setItems(dayIndex, day.items.filter((_, inner) => inner !== itemIndex))}>
                  移除此项
                </button>
              )}
            </div>
          ))}
          <button className="secondary" type="button" onClick={() => setItems(dayIndex, [...day.items, { place: "", description: "" }])}>
            添加地点
          </button>
        </fieldset>
      ))}
    </section>
  );
}
