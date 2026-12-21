import { afterEach, describe, expect, it, vi } from "vitest";
import { guideDraftInputSchema, type Guide, type GuideDraftInput } from "@/lib/guides/schema";
import { compareCandidate } from "@/components/editor/candidate-diff";
import { adoptCandidate, aiContentOf, blankDraft, candidateConflicts, localDateTime, mergeSavedSnapshot, resizeGuideDays, utcDateTime } from "@/components/editor/draft";
import { requestJson } from "@/components/editor/request";

afterEach(() => vi.unstubAllGlobals());

function draft(title: string): GuideDraftInput {
  return {
    ...blankDraft, title, slug: "hangzhou", destination: "杭州", excerpt: "简介",
    itinerary: [{ day: 1, title: "第一天", items: [{ place: "西湖", description: "游览" }] }],
  };
}

function savedGuide(content: GuideDraftInput): Guide {
  return {
    ...content,
    id: "507f1f77bcf86cd799439011",
    status: "draft",
    revision: 2,
    createdAt: "2026-09-18T00:00:00.000Z",
    updatedAt: "2026-09-18T00:01:00.000Z",
  };
}

describe("guide day changes", () => {
  const first = draft("行程").itinerary[0];
  const third = { day: 3, title: "第三天返程", items: [] };
  const sparse = { ...draft("行程"), days: 3, itinerary: [third, first] };

  it("expands sparse days without reassigning or mutating existing entries", () => {
    const resized = resizeGuideDays(sparse, 4);
    expect(resized.itinerary.map(({ day, title }) => [day, title])).toEqual([
      [1, "第一天"], [2, ""], [3, "第三天返程"], [4, ""],
    ]);
    expect(sparse.itinerary.map(({ day }) => day)).toEqual([3, 1]);
  });

  it("confirms removal of filled days even with only an introduction or a stop", () => {
    const confirm = vi.fn().mockReturnValue(false);
    vi.stubGlobal("window", { confirm });
    for (const day of [third, { ...third, title: "", dayIntro: "返程" }, { ...first, day: 3, title: "" }]) {
      const current = { ...sparse, itinerary: [day, first] };
      expect(resizeGuideDays(current, 1)).toBe(current);
    }
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("第 2 天及之后"));
    confirm.mockReturnValue(true);
    expect(resizeGuideDays(sparse, 1)).toMatchObject({ days: 1, itinerary: [first] });
  });

  it("ignores invalid sizes and removes empty days without prompting", () => {
    const current = { ...sparse, itinerary: [{ ...third, title: " ", items: [{ place: "", description: " " }] }] };
    for (const days of [3, 0, 366, 1.5, NaN]) expect(resizeGuideDays(current, days)).toBe(current);
    expect(resizeGuideDays(current, 1).itinerary).toEqual(blankDraft.itinerary);
  });
});

describe("AI candidate review", () => {
  const source = { title: "车站", url: "https://example.org", accessedAt: "2026-10-01T00:00:00Z", citedText: "进站" };
  const station = { kind: "transport" as const, title: "车站", body: "南站" };
  const first = draft("行程").itinerary[0];
  const third = { day: 3, title: "回到西湖", dayIntro: "半日慢行", items: [...first.items, ...first.items] };
  const local = { ...draft("未保存的标题"), days: 3, itinerary: [third, first], sources: [source] };
  const baseline = aiContentOf(local);
  const review = { baseline, candidate: { ...baseline, title: "新标题" } };

  it("shows a first generation without treating placeholder days as lost content", () => {
    const diff = compareCandidate({ baseline: aiContentOf(blankDraft), candidate: { ...baseline, itinerary: [third] } });
    expect(diff.fresh).toBe(true);
    expect(diff.days.map(item => item.change)).toEqual(["新增"]);
  });

  it("blocks later input, including pending days, source time and order, but allows undo", () => {
    const current = { ...local, excerpt: "新输入", itinerary: [first, third], sources: [{ ...source, accessedAt: "" }] };
    expect(candidateConflicts(baseline, current, "4")).toEqual(["excerpt", "days", "itinerary", "sources"]);
    expect(adoptCandidate(review, current, null)).toBeUndefined();
    expect(adoptCandidate(review, local, "")).toBeUndefined();
    expect(adoptCandidate(review, structuredClone(local), null)?.title).toBe("新标题");
  });

  it("treats omitted and cleared optional text alike only in the displayed diff", () => {
    const { title, url, accessedAt } = source;
    const original = { ...baseline, itinerary: [first], sources: [{ title, url, accessedAt }] };
    const cleared = {
      ...local,
      itinerary: [{ ...first, dayIntro: "", items: [{ ...first.items[0], time: "", tips: "" }] }],
      sources: [{ ...source, citedText: "" }],
    };
    const diff = compareCandidate({ baseline: aiContentOf(cleared), candidate: original });
    expect(diff.days[0].change).toBe("未改");
    expect(diff.sources.before[0].change).toBe("未改");
    expect(candidateConflicts(original, cleared, null)).toEqual(["itinerary", "sources"]);
  });

  it("keeps the latest fields outside the candidate projection", () => {
    const assets = {
      slug: "new-slug",
      coverImage: { objectKey: "cover", publicUrl: "https://example.org/cover", alt: "湖" },
      attachments: [{ id: "1", name: "路线", type: "pdf" as const, objectKey: "route", size: 1, publicUrl: "https://example.org/route" }],
    };
    const result = adoptCandidate(review, { ...local, ...assets }, null);
    expect(result).toEqual({ ...review.candidate, ...assets });
    expect(aiContentOf({ ...local, ...assets })).toEqual(baseline);
  });

  it("matches sparse days by number and shows lost days, repeated topics and cleared sources", () => {
    const bus = { ...station, title: "公交", body: "步行" };
    const fifth = { day: 5, title: "返程", items: [] };
    const diff = compareCandidate({
      baseline: { ...baseline, days: 5, itinerary: [third, first, fifth], sections: [station, bus] },
      candidate: { ...baseline, itinerary: [first, { ...third, dayIntro: "上午出发" }], sections: [station, { ...bus, body: "乘车" }], sources: [] },
    });
    expect(diff.days.map(({ day, change }) => [day, change])).toEqual([[1, "未改"], [3, "修改"], [5, "移除"]]);
    expect(diff.days[1].after?.items).toHaveLength(2);
    expect(diff.days[2].before).toEqual(fifth);
    expect(diff.sections.before.map(item => item.change)).toEqual(["未改", "修改"]);
    expect(diff.sources.before[0].change).toBe("移除");
    expect(diff.sources.after).toEqual([]);
  });

  it("does not infer renames or collapse repeated citations, and ignores only access time for display", () => {
    const later = { ...source, accessedAt: "2026-10-02T00:00:00Z" };
    const diff = compareCandidate({
      baseline: { ...baseline, sections: [station], sources: [source, source, { ...source, citedText: "出站" }] },
      candidate: { ...baseline, sections: [{ ...station, title: "换乘" }], sources: [{ ...later, citedText: "出站" }, later] },
    });
    expect(diff.sections.before[0].change).toBe("移除");
    expect(diff.sections.after[0].change).toBe("新增");
    expect(diff.sources.before.map(item => item.change)).toEqual(["未改", "移除", "未改"]);
    expect(diff.sources.after.map(item => item.change)).toEqual(["未改", "未改"]);
    expect(diff.sources.after[1].value.accessedAt).toBe(later.accessedAt);
  });
});

it("keeps edits made during a save and accepts server normalization for untouched fields", () => {
  const sent = draft("  服务端会规范化  ");
  const current = { ...sent, excerpt: "请求期间的新简介" };
  const saved = savedGuide({ ...sent, title: "服务端会规范化" });
  expect(mergeSavedSnapshot(current, sent, saved)).toEqual({ ...current, title: "服务端会规范化" });
});

describe("guide editor requests", () => {
  it("shows the specific day and missing fields from server validation", async () => {
    const result = guideDraftInputSchema.safeParse({ ...draft("保留标题"), itinerary: [{ day: 1, title: "", items: [{ place: "", description: "" }] }] });
    if (result.success) throw new Error("Expected invalid itinerary");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { message: "请求数据无效", issues: result.error.issues } }, { status: 400 })));
    const response = await requestJson("/api/guides", {});
    expect(response).toMatchObject({ kind: "error", status: 400 });
    if (response.kind !== "error") throw new Error("Expected error");
    expect(response.message).toContain("逐日行程 · 第 1 天 · 标题：请填写此项。");
    expect(response.message).toContain("地点安排 · 第 1 项 · 地点：请填写此项。");
    expect(response.message).toContain("地点安排 · 第 1 项 · 说明：请填写此项。");
  });

  it("distinguishes server errors, successful responses and lost responses", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { message: "具体错误" } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ value: "ok" }))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockRejectedValueOnce(new Error("network failed"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson<{ value: string }>("/error", {})).resolves.toEqual({ kind: "error", status: 400, message: "具体错误" });
    await expect(requestJson<{ value: string }>("/ok", {})).resolves.toEqual({ kind: "ok", data: { value: "ok" } });
    await expect(requestJson<{ value: string }>("/gateway", {})).resolves.toMatchObject({ kind: "error", status: 502, message: expect.stringContaining("刷新页面核对") });
    await expect(requestJson<{ value: string }>("/network", {})).resolves.toMatchObject({ kind: "error", status: 0, message: expect.stringContaining("刷新页面核对") });
  });
});

describe("source time editing", () => {
  it("round-trips local wall time and handles empty or invalid values", () => {
    const local = "2026-10-23T08:01";
    expect(localDateTime(utcDateTime(local))).toBe(local);
    expect(utcDateTime("")).toBe("");
    expect(utcDateTime("invalid")).toBe("");
    expect(localDateTime("invalid")).toBe("");
  });
});
