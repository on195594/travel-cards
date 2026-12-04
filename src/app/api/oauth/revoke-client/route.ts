import { z } from "zod";
import { auth } from "@/auth";
import { logAdminAction } from "@/lib/admin";
import { HttpError, readFormBody } from "@/lib/http";
import { MCP_CLIENT_ID, revokeMcpClient } from "@/lib/mcp/oauth-clients";
import { assertOAuthAdmin, oauthDisabled, oauthError, oauthRedirect } from "@/lib/mcp/oauth-http";

export const runtime = "nodejs";
const input = z.object({ client_id: z.string().regex(MCP_CLIENT_ID) }).strict();
export async function POST(request: Request) {
  const disabled = oauthDisabled();
  if (disabled) return disabled;
  try {
    const actor = assertOAuthAdmin(await auth(), request);
    const parsed = input.safeParse(await readFormBody(request));
    if (!parsed.success) throw new HttpError(400, "invalid_request", "Invalid client");
    await revokeMcpClient(parsed.data.client_id);
    logAdminAction(actor, "mcp.client.revoke", null, null, null);
    return oauthRedirect("/admin/oauth?revoked=1");
  } catch (error) {
    return oauthError(error);
  }
}
