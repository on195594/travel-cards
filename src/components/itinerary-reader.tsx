"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

type Props = { days: { day: number; content: ReactNode }[] };

export function ItineraryReader({ days }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const previous = useRef<number | null>(null);
  const single = selected !== null;
  const index = days.findIndex(item => item.day === selected);

  useEffect(() => {
    if (!single) return;
    function followAnchor() {
      const target = days.find(item => `#day-${item.day}` === location.hash);
      if (target) setSelected(target.day);
      else if (!location.hash) setSelected(days[0].day);
    }
    window.addEventListener("hashchange", followAnchor);
    return () => window.removeEventListener("hashchange", followAnchor);
  }, [days, single]);

  // Native fragment scrolling can run before a hidden row is revealed.
  useLayoutEffect(() => {
    const day = selected ?? previous.current;
    if (day !== null) document.getElementById(`day-${day}`)?.scrollIntoView({ behavior: "instant" });
    previous.current = selected;
  }, [selected]);

  function startFollowing() {
    if (single) return;
    const target = days.find(item => `#day-${item.day}` === location.hash);
    // Give Back a real day to restore even when entering from a section or the overview.
    if (!target) window.history.replaceState(null, "", `#day-${days[0].day}`);
    setSelected((target ?? days[0]).day);
  }

  return (
    <div className={single ? "itinerary-reader following" : "itinerary-reader"}>
      {days.length > 1 && (
        <div className="reader-controls">
          <div className="reader-modes" role="group" aria-label="行程阅读方式">
            <button type="button" aria-pressed={!single} onClick={() => setSelected(null)}>完整路书</button>
            <button type="button" aria-pressed={single} onClick={startFollowing}>单日随行</button>
          </div>
          {single && (
            <div className="day-selector">
              <button type="button" disabled={index === 0} onClick={() => { location.hash = `day-${days[index - 1].day}`; }}>上一天</button>
              <select aria-label="随行日期" value={selected} onChange={event => { location.hash = `day-${event.target.value}`; }}>
                {days.map(({ day }) => <option key={day} value={day}>第 {day} 天</option>)}
              </select>
              <button type="button" disabled={index === days.length - 1} onClick={() => { location.hash = `day-${days[index + 1].day}`; }}>下一天</button>
            </div>
          )}
        </div>
      )}
      {days.map(({ day, content }) => (
        <div className="guide-row day-row" id={`day-${day}`} key={day} hidden={single && day !== selected}>
          {content}
        </div>
      ))}
    </div>
  );
}
