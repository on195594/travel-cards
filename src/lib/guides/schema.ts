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
  items: z.array(z.object({
    time: z.string().max(50).optional(),
    place: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(5000),
    tips: z.string().max(2000).optional(),
  })),
});

export const sectionSchema = z.object({
  kind: z.enum(["transport", "stay", "food", "budget", "safety", "other"]),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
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

export function checkDayNumbers(value: { days: number; itinerary: Array<{ day: number }> }, context: z.RefinementCtx) {
  const seen = new Set<number>();
  for (const entry of value.itinerary) {
    if (entry.day > value.days) context.addIssue({ code: "custom", path: ["itinerary"], message: `第 ${entry.day} 天超出总天数` });
    if (seen.has(entry.day)) context.addIssue({ code: "custom", path: ["itinerary"], message: `第 ${entry.day} 天重复` });
    seen.add(entry.day);
  }
}

export const guideDraftInputSchema = draftGuideObject.superRefine(checkDayNumbers);
export const guideCreateInputSchema = draftGuideObject.extend({
  publish: z.boolean().optional(),
  status: z.enum(["draft", "published"]).optional(),
}).superRefine(checkDayNumbers);
export const guideCandidateSchema = draftGuideObject.omit({ slug: true, coverImage: true, attachments: true }).required().superRefine(checkDayNumbers);
export const guideAnswerSchema = z.object({ answer: z.string().trim().min(1), sources: z.array(sourceRefSchema) });

export const guideSchema = draftGuideObject.extend({
  id: z.string(),
  status: z.enum(["draft", "published"]),
  revision: z.number().int().min(1),
  publishedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).superRefine(checkDayNumbers);

const baseSummaryObject = z.object({
  id: z.string(),
  title: z.string(),
  slug: optionalSlug,
  destination: z.string(),
  excerpt: z.string(),
  days: z.number().int().min(1),
  coverImage: draftGuideObject.shape.coverImage.optional(),
  hasRouteTrack: z.boolean().optional(),
  hasAttachments: z.boolean().optional(),
  status: z.enum(["draft", "published"]),
  revision: z.number().int().min(1),
  publishedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const guideSummarySchema = z.preprocess((val) => {
  if (typeof val === "object" && val !== null) {
    const record = val as Record<string, unknown>;
    const attachments = Array.isArray(record.attachments) ? record.attachments : undefined;
    const hasRouteTrack = record.hasRouteTrack !== undefined
      ? record.hasRouteTrack
      : attachments
        ? attachments.some((a) => typeof a === "object" && a !== null && ((a as Record<string, unknown>).type === "gpx" || (a as Record<string, unknown>).type === "kml")) || undefined
        : undefined;
    const hasAttachments = record.hasAttachments !== undefined
      ? record.hasAttachments
      : attachments
        ? attachments.length > 0 || undefined
        : undefined;
    return {
      ...record,
      ...(hasRouteTrack !== undefined ? { hasRouteTrack } : {}),
      ...(hasAttachments !== undefined ? { hasAttachments } : {}),
    };
  }
  return val;
}, baseSummaryObject);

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

export type Guide = z.infer<typeof guideSchema>;
export type GuideSummary = z.infer<typeof guideSummarySchema>;
export type GuideDraftInput = z.infer<typeof guideDraftInputSchema>;
export type GuideCandidate = z.infer<typeof guideCandidateSchema>;
export type GuideAnswer = z.infer<typeof guideAnswerSchema>;
export type SourceRef = z.infer<typeof sourceRefSchema>;
