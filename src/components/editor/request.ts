export type ClientRequestResult<T> =
  | { kind: "ok"; data: T }
  | { kind: "error"; status: number; message: string };

const LOST_RESPONSE = "请求失败或超时，结果未确认；请刷新页面核对后再继续。";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function errorMessage(value: unknown): string | undefined {
  if (!isRecord(value) || !isRecord(value.error)) return undefined;
  const { message, issues } = value.error;
  const labels: Record<string, string> = {
    title: "标题", slug: "链接名称", destination: "目的地", excerpt: "简介", days: "天数",
    coverImage: "封面图片", alt: "图片描述", itinerary: "逐日行程", items: "地点安排",
    time: "时间", place: "地点", description: "说明", tips: "提示", sections: "实用章节",
    kind: "类型", body: "正文", sources: "来源", url: "URL", accessedAt: "访问时间", citedText: "引用内容",
    attachments: "附件", name: "附件名称",
  };
  const details = Array.isArray(issues) ? issues.filter(isRecord).map((issue) => {
    const path = Array.isArray(issue.path) ? issue.path : [];
    const field = path.map((part, index) => typeof part === "number"
      ? `第 ${part + 1} ${path[index - 1] === "itinerary" ? "天" : "项"}`
      : labels[String(part)] ?? String(part)).join(" · ");
    let reason = typeof issue.message === "string" ? issue.message : "请检查输入格式。";
    if (issue.code === "too_small" && issue.minimum === 1) reason = "请填写此项。";
    if (issue.code === "too_big") reason = issue.origin === "number" ? `不能大于 ${issue.maximum}。` : `最多 ${issue.maximum} ${issue.origin === "string" ? "个字符" : "项"}。`;
    if (issue.code === "invalid_format" && issue.format !== "regex") reason = "格式不正确，请检查。";
    return `${field || "表单"}：${reason}`;
  }) : [];
  return [typeof message === "string" ? message : "请求失败，请检查输入。", ...details].join("\n");
}

export async function requestJson<T>(
  url: string,
  options: RequestInit,
  timeoutMs = 15_000,
): Promise<ClientRequestResult<T>> {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok && response.status === 204) return { kind: "ok", data: null as T };
    const data: unknown = await response.json().catch(() => undefined);
    if (response.ok && data !== undefined) return { kind: "ok", data: data as T };
    return { kind: "error", status: response.status, message: errorMessage(data) ?? LOST_RESPONSE };
  } catch {
    return { kind: "error", status: 0, message: LOST_RESPONSE };
  }
}
