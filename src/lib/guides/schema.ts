import * as z from "zod";

const httpUrl = z.string().url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol), "URL must use http or https");
const slugSchema = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug 只能包含小写字母、数字和连字符");
const optionalSlug = z.preprocess((value) => value === "" ? undefined : value, slugSchema.optional());

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const daysInMonth = [31, (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

const accessedAtSchema = z.preprocess((value) => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      if (!isValidCalendarDate(year, month, day)) {
        return trimmed;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return `${trimmed}T00:00:00.000Z`;
      }
      const normalized = trimmed.includes(" ") ? trimmed.replace(" ", "T") : trimmed;
      const withColonOffset = normalized.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
      const target = /(?:Z|[+-]\d{2}:?\d{2})$/.test(withColonOffset) ? withColonOffset : `${withColonOffset}Z`;
      const timestamp = Date.parse(target);
      if (!Number.isNaN(timestamp)) {
        return new Date(timestamp).toISOString();
      }
    }
    return trimmed;
  }
  return value;
}, z.string().datetime());

export const sourceRefSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: httpUrl,
  accessedAt: accessedAtSchema,
  citedText: z.string().max(2000).optional(),
});

export const itineraryDaySchema = z.object({
  day: z.number().int().min(1),
  title: z.string().trim().min(1).max(200),
  dayIntro: z.string().trim().optional().overwrite(value => value || undefined)
    .describe("可选，1–2 句概括当日整体节奏与取舍逻辑，避免塞入结构化标签。"),
  items: z.array(z.object({
    time: z.string().max(50).optional(),
    place: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(5000),
    tips: z.string().max(2000).optional().describe("仅当该节点有错过闭馆、走错高速口等高代价踩坑风险时填写单句提醒；常规节点省略，整篇带提示的节点占比不超过 30%。"),
  })),
});

export const sectionSchema = z.object({
  kind: z.enum(["transport", "stay", "food", "budget", "safety", "other"]),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000).describe("支持标准 GFM Markdown 表格（| 列1 | 列2 | 加分隔行）和小标题。用 ## / ### 分组备查清单，不用全角竖线（｜）拼伪表格。"),
});

const imageAssetSchema = z.object({
  objectKey: z.string().trim().min(1).max(1000),
  publicUrl: httpUrl,
});
export const imageUploadSchema = imageAssetSchema.extend({
  variants: z.array(imageAssetSchema.extend({
    width: z.number().int().min(1).max(1600),
    height: z.number().int().min(1).max(1600),
  })).min(1).max(3).refine((variants) => new Set(variants.map((variant) => variant.width)).size === variants.length, "图片尺寸不可重复").optional(),
});
export type ImageUpload = z.infer<typeof imageUploadSchema>;

export const guideAttachmentSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  type: z.enum(["gpx", "kml", "pdf", "other"]),
  size: z.number().int().nonnegative(),
  objectKey: z.string().trim().min(1).max(1000),
  publicUrl: httpUrl,
  description: z.string().trim().max(1000).optional(),
});
export type GuideAttachment = z.infer<typeof guideAttachmentSchema>;

const draftGuideObject = z.object({
  title: z.string().trim().max(200).default(""),
  slug: optionalSlug,
  destination: z.string().trim().max(200).default(""),
  excerpt: z.string().trim().max(1000).default(""),
  days: z.number().int().min(1).max(365).default(1),
  coverImage: imageUploadSchema.extend({
    alt: z.string().trim().max(500),
  }).optional(),
  itinerary: z.array(itineraryDaySchema).default([]),
  sections: z.array(sectionSchema).default([]),
  sources: z.array(sourceRefSchema).default([]),
  attachments: z.array(guideAttachmentSchema).default([]),
});

function dayNumberIssues(value: { days: number; itinerary: Array<{ day: number }> }) {
  const issues: Array<{ code: "custom"; path: ["itinerary"]; message: string; input: number }> = [];
  const seen = new Set<number>();
  for (const entry of value.itinerary) {
    if (entry.day > value.days) issues.push({ code: "custom", path: ["itinerary"], message: `第 ${entry.day} 天超出总天数`, input: entry.day });
    if (seen.has(entry.day)) issues.push({ code: "custom", path: ["itinerary"], message: `第 ${entry.day} 天重复`, input: entry.day });
    seen.add(entry.day);
  }
  return issues;
}

export function checkDayNumbers(value: { days: number; itinerary: Array<{ day: number }> }, context: z.RefinementCtx) {
  for (const issue of dayNumberIssues(value)) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
}

export function assertDayNumbers(value: { days: number; itinerary: Array<{ day: number }> }): void {
  const issues = dayNumberIssues(value);
  if (issues.length) throw new z.ZodError(issues);
}

export const guideDraftInputSchema = draftGuideObject.superRefine(checkDayNumbers);
export const guideCreateInputSchema = draftGuideObject.extend({
  publish: z.boolean().optional(),
  status: z.enum(["draft", "published"]).optional(),
}).superRefine(checkDayNumbers);

export const guidePatchSchema = z.object({
  expectedRevision: z.number().int().min(1),
  title: z.string().trim().max(200).optional(),
  slug: optionalSlug,
  destination: z.string().trim().max(200).optional(),
  excerpt: z.string().trim().max(1000).optional(),
  days: z.number().int().min(1).max(365).optional(),
  coverImage: draftGuideObject.shape.coverImage.optional(),
  itinerary: z.array(itineraryDaySchema).optional(),
  sections: z.array(sectionSchema).optional(),
  sources: z.array(sourceRefSchema).optional(),
  attachments: z.array(guideAttachmentSchema).optional(),
});
export const expectedRevisionSchema = z.object({ expectedRevision: z.number().int().min(1) });

export const MAX_SEARCH_QUERY_LENGTH = 200;
export type GuideListOptions = { q?: string; limit?: number };

export type GuideDraftInput = z.infer<typeof guideDraftInputSchema>;
export type Guide = GuideDraftInput & {
  id: string;
  status: "draft" | "published";
  revision: number;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
};
export type GuideCandidate = Omit<Guide, "id" | "slug" | "coverImage" | "attachments" | "status" | "revision" | "publishedAt" | "createdAt" | "updatedAt">;
export type GuideAnswer = { answer: string; sources: SourceRef[] };
export type GuideSummary = Pick<Guide, "id" | "title" | "slug" | "destination" | "excerpt" | "days" | "coverImage" | "status" | "revision" | "publishedAt" | "createdAt" | "updatedAt"> & {
  hasRouteTrack?: true;
  hasAttachments?: true;
};

export function guideContent(guide: Guide): GuideDraftInput {
  return {
    title: guide.title,
    ...(guide.slug ? { slug: guide.slug } : {}),
    destination: guide.destination,
    excerpt: guide.excerpt,
    days: guide.days,
    ...(guide.coverImage ? { coverImage: guide.coverImage } : {}),
    itinerary: guide.itinerary,
    sections: guide.sections,
    sources: guide.sources,
    attachments: guide.attachments ?? [],
  };
}

export function toGuideSummary(guide: GuideSummary & { attachments?: { type: string }[] }): GuideSummary {
  const { id, title, slug, destination, excerpt, days, coverImage, status, revision, publishedAt, createdAt, updatedAt } = guide;
  const attachments = guide.attachments ?? [];
  return {
    id, title, slug, destination, excerpt, days, coverImage, status, revision, publishedAt, createdAt, updatedAt,
    ...(attachments.some((a) => a.type === "gpx" || a.type === "kml") && { hasRouteTrack: true }),
    ...(attachments.length > 0 && { hasAttachments: true }),
  };
}
export type SourceRef = z.infer<typeof sourceRefSchema>;
