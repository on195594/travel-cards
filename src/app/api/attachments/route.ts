import { randomUUID } from "node:crypto";
import { requireCapability } from "@/auth";
import { assertSameOrigin, jsonError, HttpError, PRIVATE_NO_STORE_HEADERS, readMultipartForm } from "@/lib/http";
import { MAX_ATTACHMENT_MULTIPART_BYTES, uploadAttachment } from "@/lib/storage/attachments";
import type { GuideAttachment } from "@/lib/guides/schema";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireCapability(request, "attachment.upload");
    assertSameOrigin(request);

    const form = await readMultipartForm(request, MAX_ATTACHMENT_MULTIPART_BYTES);

    const file = form.get("file");
    if (!file || typeof file === "string") {
      throw new HttpError(400, "INVALID_UPLOAD_SHAPE", "上传请求必须包含 file 文件字段");
    }

    const rawName = form.get("name");
    const customName = typeof rawName === "string" && rawName.trim() ? rawName.trim() : (typeof file.name === "string" ? file.name.trim() : "attachment");
    if (!customName || customName.length > 200) {
      throw new HttpError(400, "INVALID_ATTACHMENT_NAME", "附件名称不能为空且不能超过 200 个字符");
    }

    const rawDescription = form.get("description");
    const description = typeof rawDescription === "string" && rawDescription.trim() ? rawDescription.trim() : undefined;
    if (description && description.length > 1000) {
      throw new HttpError(400, "INVALID_ATTACHMENT_DESCRIPTION", "附件描述不能超过 1000 个字符");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await uploadAttachment(bytes, customName);

    const attachment: GuideAttachment = {
      id: randomUUID(),
      name: customName,
      type: uploaded.type,
      size: uploaded.size,
      objectKey: uploaded.objectKey,
      publicUrl: uploaded.publicUrl,
      ...(description ? { description } : {}),
    };

    return Response.json({ attachment }, { status: 201, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    return jsonError(error);
  }
}
