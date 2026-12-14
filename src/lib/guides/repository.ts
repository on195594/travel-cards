import mongoose, { Schema } from "mongoose";
import { connectDb } from "@/lib/db";
import {
  toGuideSummary,
  type Guide,
  type GuideSummary,
} from "./schema";

const guideMongooseSchema = new Schema(
  {
    title: { type: String, default: "" },
    slug: String,
    destination: { type: String, default: "" },
    excerpt: { type: String, default: "" },
    days: { type: Number, default: 1 },
    coverImage: Schema.Types.Mixed,
    itinerary: { type: [Schema.Types.Mixed], default: [] },
    sections: { type: [Schema.Types.Mixed], default: [] },
    sources: { type: [Schema.Types.Mixed], default: [] },
    attachments: { type: [Schema.Types.Mixed], default: [] },
    status: { type: String, default: "draft" },
    revision: { type: Number, default: 1 },
    publishedAt: Date,
    slugLocked: { type: Boolean, default: false, select: false },
  },
  { timestamps: true, versionKey: false }
);

guideMongooseSchema.index(
  { slug: 1 },
  { unique: true, partialFilterExpression: { slug: { $type: "string" } } }
);
guideMongooseSchema.index({ status: 1, publishedAt: -1 });
guideMongooseSchema.index({ updatedAt: -1 });

const GuideModel =
  mongoose.models.Guide || mongoose.model("Guide", guideMongooseSchema);

function objectId(id: string) {
  return mongoose.isObjectIdOrHexString(id)
    ? new mongoose.Types.ObjectId(id)
    : undefined;
}

async function ready() {
  await connectDb();
  await GuideModel.init();
}

type RawGuide = Omit<Guide, "id" | "publishedAt" | "createdAt" | "updatedAt" | "sources"> & {
  _id: unknown;
  publishedAt?: Date | string;
  createdAt: Date | string;
  updatedAt: Date | string;
  sources?: Array<Omit<Guide["sources"][number], "accessedAt"> & { accessedAt: Date | string }>;
};

function serialized(record: Record<string, unknown>): Guide {
  const doc = record as unknown as RawGuide;
  const cover = doc.coverImage?.objectKey
    ? {
        objectKey: doc.coverImage.objectKey,
        publicUrl: doc.coverImage.publicUrl,
        alt: doc.coverImage.alt ?? "",
        ...(doc.coverImage.variants?.length ? { variants: doc.coverImage.variants } : {}),
      }
    : undefined;
  return {
    id: String(doc._id),
    title: doc.title ?? "",
    ...(doc.slug ? { slug: doc.slug } : {}),
    destination: doc.destination ?? "",
    excerpt: doc.excerpt ?? "",
    days: doc.days ?? 1,
    ...(cover ? { coverImage: cover } : {}),
    itinerary: doc.itinerary ?? [],
    sections: doc.sections ?? [],
    sources: (doc.sources ?? []).map((source) => ({
      ...source,
      accessedAt: new Date(source.accessedAt).toISOString(),
    })),
    attachments: doc.attachments ?? [],
    status: doc.status,
    revision: doc.revision,
    publishedAt: doc.publishedAt ? new Date(doc.publishedAt).toISOString() : undefined,
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

function serializedSummary(record: Record<string, unknown>): GuideSummary {
  return toGuideSummary({
    ...record,
    id: String(record._id),
    createdAt: new Date(record.createdAt as Date).toISOString(),
    updatedAt: new Date(record.updatedAt as Date).toISOString(),
    publishedAt: record.publishedAt
      ? new Date(record.publishedAt as Date).toISOString()
      : undefined,
  } as Parameters<typeof toGuideSummary>[0]);
}

function searchFilter(q: string | undefined) {
  if (!q) return undefined;
  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  return [{ title: regex }, { destination: regex }, { excerpt: regex }];
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripUndefined) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [key, stripUndefined(entry)]),
    ) as T;
  }
  return value;
}

export async function insertGuide(values: Record<string, unknown>): Promise<Guide> {
  await ready();
  const record = await GuideModel.create(stripUndefined(values));
  return serialized(record.toObject() as Record<string, unknown>);
}

export async function findGuideById(id: string): Promise<Guide | null> {
  const _id = objectId(id);
  if (!_id) return null;
  await ready();
  const record = await GuideModel.findById(_id).lean();
  return record ? serialized(record as Record<string, unknown>) : null;
}

export async function findGuideBySlug(slug: string): Promise<Guide | null> {
  await ready();
  const record = await GuideModel.findOne({ slug }).lean();
  return record ? serialized(record as Record<string, unknown>) : null;
}

export async function findPublishedGuideBySlug(slug: string): Promise<Guide | null> {
  await ready();
  const record = await GuideModel.findOne({ slug, status: "published" }).lean();
  return record ? serialized(record as Record<string, unknown>) : null;
}

export async function findPublishedGuideSummaries(q: string | undefined, limit: number): Promise<GuideSummary[]> {
  await ready();
  const filter: Record<string, unknown> = { status: "published" };
  const search = searchFilter(q);
  if (search) filter.$or = search;
  const records = await GuideModel.find(filter)
    .select("title slug destination excerpt days coverImage attachments.type status revision publishedAt createdAt updatedAt")
    .sort({ publishedAt: -1 })
    .limit(limit)
    .lean();
  return records.map((record) => serializedSummary(record as Record<string, unknown>));
}

export async function findPublishedDestinations(): Promise<string[]> {
  await ready();
  const records = await GuideModel.find({ status: "published" })
    .select("destination -_id").sort({ publishedAt: -1 }).lean();
  return [...new Set(records.map((record) => (record.destination ?? "").trim()).filter(Boolean))];
}

export async function findPublishedSitemapEntries(): Promise<Array<{ slug: string; updatedAt: string }>> {
  await ready();
  const records = await GuideModel.find({ status: "published" })
    .select("slug updatedAt -_id").sort({ publishedAt: -1 }).lean<Array<{ slug: string; updatedAt: Date }>>();
  return records.map((record) => ({ slug: record.slug, updatedAt: record.updatedAt.toISOString() }));
}

export async function findAdminGuideSummaries(q: string | undefined, limit: number): Promise<GuideSummary[]> {
  await ready();
  const filter: Record<string, unknown> = {};
  const search = searchFilter(q);
  if (search) filter.$or = [...search, { slug: search[0].title }];
  const records = await GuideModel.find(filter)
    .select("title slug destination excerpt days coverImage attachments.type status revision publishedAt createdAt updatedAt")
    .sort({ updatedAt: -1 })
    .limit(limit)
    .lean();
  return records.map((record) => serializedSummary(record as Record<string, unknown>));
}

export async function guideExists(id: string): Promise<boolean> {
  const _id = objectId(id);
  if (!_id) return false;
  await ready();
  return Boolean(await GuideModel.exists({ _id }));
}

export async function guideSlugIsLocked(id: string): Promise<boolean> {
  const _id = objectId(id);
  if (!_id) return false;
  await ready();
  return Boolean(await GuideModel.exists({ _id, slugLocked: true }));
}

export async function updateGuideRecord(
  id: string,
  expectedRevision: number,
  setValues: Record<string, unknown>,
  unsetValues: Record<string, 1>
): Promise<Guide | null> {
  const _id = objectId(id);
  if (!_id) return null;
  await ready();
  const record = await GuideModel.findOneAndUpdate(
    { _id, revision: expectedRevision },
    {
      $set: stripUndefined(setValues),
      ...(Object.keys(unsetValues).length ? { $unset: unsetValues } : {}),
      $inc: { revision: 1 },
    },
    { returnDocument: "after" }
  ).lean();
  return record ? serialized(record as Record<string, unknown>) : null;
}

export async function setGuidePublished(
  id: string,
  expectedRevision: number
): Promise<Guide | null> {
  const _id = objectId(id);
  if (!_id) return null;
  await ready();
  const record = await GuideModel.findOneAndUpdate(
    { _id, revision: expectedRevision },
    {
      $set: { status: "published", publishedAt: new Date(), slugLocked: true },
      $inc: { revision: 1 },
    },
    { returnDocument: "after" }
  ).lean();
  return record ? serialized(record as Record<string, unknown>) : null;
}

export async function setGuideUnpublished(
  id: string,
  expectedRevision: number,
  keepSlugLocked: boolean
): Promise<Guide | null> {
  const _id = objectId(id);
  if (!_id) return null;
  await ready();
  const record = await GuideModel.findOneAndUpdate(
    { _id, revision: expectedRevision },
    {
      $set: {
        status: "draft",
        ...(keepSlugLocked ? { slugLocked: true } : {}),
      },
      $unset: { publishedAt: 1 },
      $inc: { revision: 1 },
    },
    { returnDocument: "after" }
  ).lean();
  return record ? serialized(record as Record<string, unknown>) : null;
}

export async function deleteGuideRecord(
  id: string,
  expectedRevision: number
): Promise<{ id: string; slug?: string; revision: number } | null> {
  const _id = objectId(id);
  if (!_id) return null;
  await ready();
  const record = await GuideModel.findOneAndDelete({ _id, revision: expectedRevision }).lean();
  return record ? { id: String(record._id), slug: record.slug || undefined, revision: record.revision } : null;
}
