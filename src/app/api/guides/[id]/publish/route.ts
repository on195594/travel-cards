import { requireCapability } from "@/auth";
import { logAdminAction } from "@/lib/admin";
import { publishGuide } from "@/lib/guides/service";
import { jsonError, PRIVATE_NO_STORE_HEADERS, readJson } from "@/lib/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireCapability(request, "guide.publish");
    const guide = await publishGuide((await params).id, await readJson(request));
    logAdminAction(actor, "guide.publish", guide.id, guide.revision - 1, guide.revision);
    return Response.json({ guide }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    return jsonError(error);
  }
}
