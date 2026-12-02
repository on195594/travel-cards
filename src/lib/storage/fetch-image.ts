import { HttpError } from "@/lib/http";
import { fetchPublicBytes } from "./fetch-public";
import { detectImageMime, MAX_FILE_BYTES } from "./r2";

export async function fetchImageFromUrl(rawUrl: string) {
  const { bytes } = await fetchPublicBytes(rawUrl, {
    label: "图片",
    accept: "image/webp,image/png,image/jpeg;q=0.9,image/*;q=0.8",
    maxBytes: MAX_FILE_BYTES,
    maxBytesMessage: "图片文件不能超过 10 MiB",
    fetchErrorCode: "IMAGE_FETCH_FAILED",
  });
  const mime = detectImageMime(bytes);
  if (!mime) throw new HttpError(400, "INVALID_IMAGE", "不支持的图片格式，仅支持 JPEG、PNG 和 WebP");
  return { bytes, mime };
}
