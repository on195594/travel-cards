import type { output } from "zod";
import { revalidateTag } from "next/cache";
import { HttpError } from "@/lib/http";
import {
  guideCreateInputSchema,
  guideDraftInputSchema,
  guidePatchSchema,
  expectedRevisionSchema,
  MAX_SEARCH_QUERY_LENGTH,
  type Guide,
  type GuideDraftInput,
  type GuideListOptions,
  type GuideSummary,
} from "./schema";
import {
  deleteGuideRecord,
  findAdminGuideSummaries,
  findGuideById,
  findGuideBySlug,
  findPublishedGuideSummaries,
  guideExists,
  guideSlugIsLocked,
  insertGuide,
  setGuidePublished,
  setGuideUnpublished,
  updateGuideRecord,
} from "./repository";

export {
  findPublishedDestinations as listPublishedDestinations,
  findPublishedGuideBySlug as getPublishedGuideBySlug,
  findPublishedSitemapEntries as listPublishedSitemapEntries,
} from "./repository";

export const PUBLISHED_GUIDES_TAG = "published-guides";

// Every successful write expires the public data cache; the next visitor reads fresh data.
function written<T>(result: T): T {
  revalidateTag(PUBLISHED_GUIDES_TAG, { expire: 0 });
  return result;
}

function searchQuery(options: GuideListOptions): string | undefined {
  const q = options.q?.trim();
  if (q && q.length > MAX_SEARCH_QUERY_LENGTH) {
    throw new HttpError(
      400,
      "SEARCH_QUERY_TOO_LONG",
      "搜索关键词不能超过 200 个字符"
    );
  }
  return q || undefined;
}

async function findByIdOrThrow(id: string): Promise<Guide> {
  const guide = await findGuideById(id);
  if (!guide) throw new HttpError(404, "NOT_FOUND", "攻略不存在");
  return guide;
}

async function conflictOrMissing(id: string): Promise<never> {
  if (await guideExists(id)) {
    throw new HttpError(
      409,
      "REVISION_CONFLICT",
      "攻略已被其他编辑更新，请保留当前内容并刷新后重试"
    );
  }
  throw new HttpError(404, "NOT_FOUND", "攻略不存在");
}

function contentOf(guide: Guide): GuideDraftInput {
  return {
    title: guide.title,
    slug: guide.slug,
    destination: guide.destination,
    excerpt: guide.excerpt,
    days: guide.days,
    coverImage: guide.coverImage,
    itinerary: guide.itinerary,
    sections: guide.sections,
    sources: guide.sources,
    attachments: guide.attachments ?? [],
  };
}

function validatePublish(
  guide: Pick<
    GuideDraftInput,
    "title" | "slug" | "destination" | "excerpt" | "coverImage" | "itinerary"
  >
) {
  if (
    !guide.title ||
    !guide.slug ||
    !guide.destination ||
    !guide.excerpt ||
    !guide.coverImage?.alt ||
    !guide.coverImage.publicUrl ||
    guide.itinerary.length < 1
  ) {
    throw new HttpError(
      400,
      "PUBLISH_REQUIREMENTS",
      "发布前需填写标题、slug、目的地、简介、封面与 alt，并至少包含一天行程"
    );
  }
}

export async function createGuide(input: unknown): Promise<Guide> {
  return saveGuideFromCreateInput(guideCreateInputSchema.parse(input));
}

export async function saveGuideFromCreateInput(
  { publish, status, ...values }: output<typeof guideCreateInputSchema>,
  upsertBySlug = false,
): Promise<Guide> {
  const shouldPublish = publish === true || status === "published";
  if (upsertBySlug && values.slug) {
    const current = await findGuideBySlug(values.slug);
    if (current) return saveGuideUpdate(current, values, shouldPublish);
  }
  if (shouldPublish) validatePublish(values);
  const now = new Date();
  return written(await insertGuide({
    ...values,
    status: shouldPublish ? "published" : "draft",
    revision: 1,
    publishedAt: shouldPublish ? now : undefined,
    slugLocked: shouldPublish ? true : undefined,
  }));
}

export async function listPublishedGuides(
  options: GuideListOptions = {}
): Promise<GuideSummary[]> {
  return findPublishedGuideSummaries(searchQuery(options), options.limit ?? 100);
}

export async function listAdminGuides(
  options: GuideListOptions = {}
): Promise<GuideSummary[]> {
  return findAdminGuideSummaries(searchQuery(options), options.limit ?? 100);
}

export async function getGuideById(id: string): Promise<Guide> {
  return findByIdOrThrow(id);
}

export async function getGuideBySlug(slug: string): Promise<Guide> {
  const guide = await findGuideBySlug(slug);
  if (!guide) throw new HttpError(404, "NOT_FOUND", "攻略不存在");
  return guide;
}

export async function updateGuide(id: string, input: unknown): Promise<Guide> {
  const { expectedRevision, ...patch } = guidePatchSchema.parse(input);
  const current = await findByIdOrThrow(id);
  if (current.revision !== expectedRevision) return conflictOrMissing(id);
  return patchGuide(current, patch);
}

export async function patchGuide(current: Guide, patch: Omit<output<typeof guidePatchSchema>, "expectedRevision">, publish = false): Promise<Guide> {
  const merged = guideDraftInputSchema.parse({
    ...contentOf(current),
    ...patch,
  });
  return saveGuideUpdate(current, merged, publish, patch);
}

async function saveGuideUpdate(current: Guide, merged: GuideDraftInput, publish = false, changes?: Partial<GuideDraftInput>): Promise<Guide> {
  const { id, revision } = current;
  if (merged.slug !== current.slug &&
    (current.status === "published" || (await guideSlugIsLocked(id)))) {
    throw new HttpError(
      400,
      "PUBLISHED_SLUG_IMMUTABLE",
      "已发布攻略的 slug 不可修改"
    );
  }
  if (publish || current.status === "published") validatePublish(merged);

  const setValues: Record<string, unknown> = { ...(changes ?? merged) };
  if (publish && current.status !== "published") {
    Object.assign(setValues, { status: "published", publishedAt: new Date(), slugLocked: true });
  }
  const unsetValues: Record<string, 1> = {};
  if ((!changes || "slug" in changes) && !merged.slug) {
    delete setValues.slug;
    unsetValues.slug = 1;
  }
  if ((!changes || "coverImage" in changes) && !merged.coverImage) {
    delete setValues.coverImage;
    unsetValues.coverImage = 1;
  }
  return written(
    (await updateGuideRecord(id, revision, setValues, unsetValues)) ??
    (await conflictOrMissing(id))
  );
}

export async function publishGuide(
  id: string,
  input: unknown
): Promise<Guide> {
  const { expectedRevision } = expectedRevisionSchema.parse(input);
  const current = await findByIdOrThrow(id);
  if (current.revision !== expectedRevision) return conflictOrMissing(id);
  validatePublish(current);
  return written(
    (await setGuidePublished(id, expectedRevision)) ?? (await conflictOrMissing(id))
  );
}

export async function unpublishGuide(
  id: string,
  input: unknown
): Promise<Guide> {
  const { expectedRevision } = expectedRevisionSchema.parse(input);
  const current = await findByIdOrThrow(id);
  if (current.revision !== expectedRevision) return conflictOrMissing(id);
  return written(
    (await setGuideUnpublished(
      id,
      expectedRevision,
      current.status === "published"
    )) ?? (await conflictOrMissing(id))
  );
}

export async function deleteGuide(
  id: string,
  input: unknown
): Promise<{ id: string; slug?: string; revision: number }> {
  const { expectedRevision } = expectedRevisionSchema.parse(input);
  return written(
    (await deleteGuideRecord(id, expectedRevision)) ?? (await conflictOrMissing(id))
  );
}
