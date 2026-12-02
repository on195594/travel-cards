import { HttpError, readJsonBody } from "@/lib/http";
import { MCP_REGISTRATION_MAX_BYTES, registerMcpClient, takeMcpRegistrationQuota } from "@/lib/mcp/oauth-clients";
import { OAUTH_HEADERS, oauthCorsHeaders, oauthDisabled } from "@/lib/mcp/oauth-http";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const disabled = oauthDisabled();
  if (disabled) return disabled;
  const cors = oauthCorsHeaders(request, ["POST", "OPTIONS"]);
  try {
    // DCR is intentionally unauthenticated; every attempt consumes quota before parsing.
    const quota = await takeMcpRegistrationQuota();
    if (!quota.allowed) {
      return Response.json({ error: "rate_limit_exceeded" }, {
        status: 429, headers: { ...OAUTH_HEADERS, ...cors, "Retry-After": String(quota.retryAfter) },
      });
    }
    const metadata = await readJsonBody(request, MCP_REGISTRATION_MAX_BYTES);
    return Response.json(await registerMcpClient(metadata), { status: 201, headers: { ...OAUTH_HEADERS, ...cors } });
  } catch (error) {
    if (error instanceof HttpError) {
      const code = error.code === "invalid_redirect_uri" ? error.code : "invalid_client_metadata";
      return Response.json({ error: code, error_description: "Invalid registration request" }, { status: error.status, headers: { ...OAUTH_HEADERS, ...cors } });
    }
    console.error("OAuth registration failed", error instanceof Error ? error.name : "UnknownError");
    return Response.json({ error: "server_error" }, { status: 500, headers: { ...OAUTH_HEADERS, ...cors } });
  }
}

export async function OPTIONS(request: Request): Promise<Response> {
  const disabled = oauthDisabled();
  if (disabled) return disabled;
  const cors = oauthCorsHeaders(request, ["POST", "OPTIONS"]);
  return new Response(null, { status: 204, headers: { ...OAUTH_HEADERS, ...cors, Allow: "POST, OPTIONS" } });
}
