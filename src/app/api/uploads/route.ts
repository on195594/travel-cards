import { requireCapability } from "@/auth";
import { assertSameOrigin, jsonError, HttpError, PRIVATE_NO_STORE_HEADERS, readMultipartForm } from "@/lib/http";
import { MAX_MULTIPART_BYTES, uploadImage } from "@/lib/storage/r2";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireCapability(request, "image.upload");
    assertSameOrigin(request);

    const form = await readMultipartForm(request, MAX_MULTIPART_BYTES);
    const entries = [...form.entries()];
    if (entries.length !== 1 || entries[0][0] !== "file" || typeof entries[0][1] === "string") {
      throw new HttpError(400, "INVALID_UPLOAD_SHAPE", "上传请求必须且只能包含一个 file 字段");
    }
    const file = entries[0][1];
    const result = await uploadImage(new Uint8Array(await file.arrayBuffer()), file.type);
    return Response.json(result, { status: 201, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    return jsonError(error);
  }
}
