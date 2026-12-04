import mongoose, { Schema } from "mongoose";
import { connectDb } from "@/lib/db";
import {
  guideSchema,
  toGuideSummary,
  type Guide,
  type GuideSummary,
} from "./schema";

const itemMongooseSchema = new Schema(
  {
    time: String,
    place: { type: String, required: true },
    description: { type: String, required: true },
    tips: String,
  },
  { _id: false }
);

const itineraryMongooseSchema = new Schema(
  {
    day: { type: Number, required: true },
    title: { type: String, required: true },
    dayIntro: String,
    items: { type: [itemMongooseSchema], default: [] },
  },
  { _id: false }
);

const sectionMongooseSchema = new Schema(
  {
    kind: {
      type: String,
      enum: ["transport", "stay", "food", "budget", "safety", "other"],
      required: true,
    },
    title: { type: String, required: true },
    body: { type: String, required: true },
  },
  { _id: false }
);

const sourceMongooseSchema = new Schema(
  {
    title: { type: String, required: true },
    url: { type: String, required: true },
    accessedAt: { type: Date, required: true },
    citedText: String,
  },
  { _id: false }
);

const attachmentMongooseSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    type: {
      type: String,
      enum: ["gpx", "kml", "pdf", "other"],
      required: true,
    },
    size: { type: Number, required: true },
    objectKey: { type: String, required: true },
    publicUrl: { type: String, required: true },
    description: String,
  },
  { _id: false }
);

const guideMongooseSchema = new Schema(
  {
    title: { type: String, default: "" },
    slug: String,
    destination: { type: String, default: "" },
    excerpt: { type: String, default: "" },
    days: { type: Number, default: 1 },
    coverImage: {
      objectKey: String, publicUrl: String, alt: String, _id: false,
      variants: { type: [new Schema({ objectKey: String, publicUrl: String, width: Number, height: Number }, { _id: false })], default: undefined },
    },
    itinerary: { type: [itineraryMongooseSchema], default: [] },
    sections: { type: [sectionMongooseSchema], default: [] },
    sources: { type: [sourceMongooseSchema], default: [] },
    attachments: { type: [attachmentMongooseSchema], default: [] },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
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

function serialized(record: Record<string, unknown>): Guide {
  return guideSchema.parse({
    ...record,
    id: String(record._id),
    _id: undefined,
    createdAt: new Date(record.createdAt as Date).toISOString(),
    updatedAt: new Date(record.updatedAt as Date).toISOString(),
    publishedAt: record.publishedAt
      ? new Date(record.publishedAt as Date).toISOString()
      : undefined,
    sources: Array.isArray(record.sources)
      ? record.sources.map((source) => ({
          ...(source as Record<string, unknown>),
          accessedAt: new Date(
            (source as Record<string, unknown>).accessedAt as Date
          ).toISOString(),
        }))
      : [],
  });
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

export async function insertGuide(values: Record<string, unknown>): Promise<Guide> {
  await ready();
  const record = await GuideModel.create(values);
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
      $set: setValues,
      ...(Object.keys(unsetValues).length ? { $unset: unsetValues } : {}),
      $inc: { revision: 1 },
    },
    { returnDocument: "after", runValidators: true }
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
    { returnDocument: "after", runValidators: true }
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
    { returnDocument: "after", runValidators: true }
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
