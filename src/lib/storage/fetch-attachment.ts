import {
  type AttachmentType,
  MAX_ATTACHMENT_BYTES,
  validateAttachment,
} from "./attachments";
import { fetchPublicBytes } from "./fetch-public";

export async function fetchAttachmentFromUrl(rawUrl: string, expectedType?: AttachmentType) {
  const { bytes, finalUrl } = await fetchPublicBytes(rawUrl, {
    label: "附件",
    accept: "application/pdf,application/gpx+xml,application/vnd.google-earth.kml+xml,text/xml,*/*;q=0.8",
    maxBytes: MAX_ATTACHMENT_BYTES,
    maxBytesMessage: "附件文件不能超过 20 MiB",
    fetchErrorCode: "ATTACHMENT_FETCH_FAILED",
  });
  const filename = finalUrl.pathname.split("/").pop() || "";
  const validated = validateAttachment(bytes, expectedType, filename);
  return { bytes, ...validated };
}
