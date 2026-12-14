import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST, GET, DELETE, OPTIONS } from "@/app/mcp/route";
import type { AiGuideScope } from "@/lib/capabilities";
import { issueMcpAccessToken } from "@/lib/mcp/access-grants";
import { authorizeMcpClient, registerMcpClient } from "@/lib/mcp/oauth-clients";
import { consumeMcpToolCall, MCP_TOOL_CALLS_PER_MINUTE } from "@/lib/mcp/rate-limit";

const fakeAuth = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ auth: fakeAuth }));

const runId = process.env.TRAVEL_CARDS_TEST_RUN_ID;
if (!runId || !/^[a-z0-9_]+$/.test(runId)) throw new Error("Run database tests through npm test");

const origin = "https://travel.example.test";
const admin = { authKind: "session" as const, actorLabel: "admin@example.test", user: { id: "admin", email: "admin@example.test" } };
const allScopes: AiGuideScope[] = ["guide.read", "guide.create", "guide.update", "guide.publish", "image.upload", "attachment.upload"];
const draft = {
  title: "MCP HTTP 杭州",
  slug: "mcp-http-hangzhou",
  destination: "杭州",
  excerpt: "西湖漫步",
  days: 1,
  coverImage: { objectKey: "guides/test.jpg", publicUrl: "https://images.example.test/test.jpg", alt: "西湖" },
  itinerary: [{ day: 1, title: "西湖", items: [{ place: "西湖", description: "步行" }] }],
};

function ownedDb() {
  if (!mongoose.connection.db || mongoose.connection.db.databaseName !== `travel_cards_test_${runId}`) {
    throw new Error("Refusing non-test database access");
  }
  return mongoose.connection.db;
}

async function grant(scopes = allScopes) {
  const c = await registerMcpClient({
    redirect_uris: ["https://fake-client.example.test/callback"],
    token_endpoint_auth_method: "none",
    scope: scopes.join(" "),
  });
  await authorizeMcpClient(c.client_id, scopes);
  const accessToken = await issueMcpAccessToken(c.client_id, scopes);
  const row = await ownedDb().collection("mcp_access_grants").findOne({ tokenHash: createHash("sha256").update(accessToken).digest("hex") });
  return { clientId: c.client_id, accessToken, grantId: String(row!._id) };
}

const version = "2026-07-28";
const meta = { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": {} };

function request(accessToken: string | null, message: unknown, extraHeaders: Record<string, string> = {}) {
  const body = message as { method?: string; params?: { name?: string } };
  return new Request(origin + "/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": version,
      "Mcp-Method": body.method ?? "server/discover",
      ...(body.method === "tools/call" && typeof body.params?.name === "string" ? { "Mcp-Name": body.params.name } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...extraHeaders,
    },
    body: JSON.stringify(message),
  });
}

function legacy(accessToken: string, method: string, params: Record<string, unknown> = {}, id = 1, extraHeaders: Record<string, string> = {}) {
  const req = request(accessToken, { jsonrpc: "2.0", id, method, params }, extraHeaders);
  if (!("MCP-Protocol-Version" in extraHeaders)) req.headers.delete("MCP-Protocol-Version");
  req.headers.delete("Mcp-Method");
  req.headers.delete("Mcp-Name");
  return req;
}

// The 2025 stateless transport answers over SSE; take the single data event.
async function legacyBody(response: Response) {
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data ? data.slice(6) : text);
}

function rpc(method: string, params: Record<string, unknown> = {}, id: string | number = 1) {
  return { jsonrpc: "2.0", id, method, params: { _meta: meta, ...params } };
}

async function call(accessToken: string, name: string, args: unknown = {}) {
  const response = await POST(request(accessToken, rpc("tools/call", { name, arguments: args })));
  return { response, body: await response.json() };
}

beforeEach(() => {
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("MCP_OAUTH_ENABLED", "true");
  vi.stubEnv("HERMES_API_TOKEN", "legacy-token-at-least-16-characters");
  fakeAuth.mockResolvedValue({ user: admin.user });
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fakeAuth.mockReset();
  if (!mongoose.connection.db) return;
  const db = ownedDb();
  for (const c of ["mcp_oauth_clients", "mcp_oauth_registration_windows", "mcp_access_grants"]) {
    await db.collection(c).deleteMany({});
  }
  await db.collection("guides").deleteMany({ slug: /^mcp-http-/ });
});

afterAll(async () => {
  await mongoose.disconnect();
  global.mongooseConnection = undefined;
});

describe("formal MCP HTTP via official SDK (real isolated DB, fake approved OAuth clients)", () => {
  it("keeps CORS and readable error headers for modern failures, rate limits, and legacy handshakes", async () => {
    const gemini = "https://gemini.google.com";
    async function postGemini(req: Request) {
      const response = await POST(req);
      expect(response.headers.get("access-control-allow-origin")).toBe(gemini);
      expect(response.headers.get("vary")).toContain("Origin");
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");
      expect(response.headers.get("access-control-expose-headers")).toContain("Retry-After");
      return response;
    }

    const reader = await grant(["guide.read"]);
    const denied = await postGemini(request(reader.accessToken, rpc("tools/call", { name: "create_guide", arguments: draft }), { Origin: gemini }));
    expect(denied.status).toBe(403);
    expect(denied.headers.get("www-authenticate")).toContain('scope="guide.read guide.create"');

    const unknown = await postGemini(request(reader.accessToken, rpc("tools/call", { name: "unknown_tool", arguments: {} }), { Origin: gemini }));
    expect(unknown.status).toBe(200);
    expect((await unknown.json()).error.code).toBe(-32602);

    const legacyInit = await postGemini(legacy(reader.accessToken, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "gemini", version: "1" } }, 1, { Origin: gemini }));
    expect(legacyInit.status).toBe(200);
    expect((await legacyBody(legacyInit)).result.protocolVersion).toBe("2025-11-25");

    expect(await ownedDb().collection("guides").countDocuments({ slug: /^mcp-http-/ })).toBe(0);
  });

  it("is closed by default and returns 401 discovery challenges before reading bodies", async () => {
    vi.stubEnv("MCP_OAUTH_ENABLED", "false");
    const closedReq = request(null, rpc("tools/list"));
    expect((await POST(closedReq)).status).toBe(404);
    expect(closedReq.bodyUsed).toBe(false);
    expect((await GET(new Request(origin + "/mcp"))).status).toBe(404);

    vi.stubEnv("MCP_OAUTH_ENABLED", "true");
    for (const value of [null, "legacy-token-at-least-16-characters", "invalid-token"]) {
      const req = request(value, rpc("tools/call", { name: "create_guide", arguments: draft }), { Cookie: "authjs.session-token=fake-cookie" });
      const res = await POST(req);
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_token", message: expect.stringMatching(/\S/) } });
      expect(req.bodyUsed).toBe(false);
      expect(res.headers.get("www-authenticate")).toContain(origin + "/.well-known/oauth-protected-resource/mcp");
      expect(res.headers.get("www-authenticate")).toContain("guide.publish");
      expect(res.headers.get("cache-control")).toContain("no-store");
    }
    expect(fakeAuth).not.toHaveBeenCalled();
  });

  it("lets a client reconnect without its stale session ID", async () => {
    const reader = await grant(["guide.read"]);
    const stale = await POST(request(reader.accessToken, rpc("tools/list"), { "Mcp-Session-Id": "expired" }));
    expect(stale.status).toBe(404);
    expect(await stale.json()).toMatchObject({ error: { code: "SESSION_NOT_FOUND", message: expect.stringMatching(/\S/) } });
    expect((await POST(request(reader.accessToken, rpc("tools/list")))).status).toBe(200);
  });

  it("discovers 2026 capabilities without initialization, disables SSE subscriptions, and lists seven scoped tools", async () => {
    const g = await grant();
    // Calls work before discovery; no connection state or prior capabilities are required.
    const list = await (await POST(request(g.accessToken, rpc("tools/list")))).json();
    expect(list.result).toMatchObject({ resultType: "complete", ttlMs: 0, cacheScope: "private" });
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual([
      "list_guides", "get_guide", "create_guide", "update_guide", "publish_guide", "upload_image", "upload_attachment",
    ]);

    const res = await POST(request(g.accessToken, rpc("server/discover")));
    expect(res.status).toBe(200);
    expect((await res.json()).result).toMatchObject({
      resultType: "complete",
      supportedVersions: [version],
      capabilities: { tools: { listChanged: false } },
      ttlMs: 0,
      cacheScope: "private",
      _meta: { "io.modelcontextprotocol/serverInfo": { name: "travel-cards" } },
    });
    expect(res.headers.get("mcp-session-id")).toBeNull();

    const listen = await POST(request(g.accessToken, rpc("subscriptions/listen", { notifications: { toolsListChanged: true } })));
    expect(listen.status).toBe(404);
    expect(listen.headers.get("content-type")).toContain("application/json");
    expect((await listen.json()).error.code).toBe(-32601);

    for (const handler of [GET, DELETE]) {
      const unsupported = await handler(new Request(origin + "/mcp", { headers: { Authorization: `Bearer ${g.accessToken}` } }));
      expect(unsupported.status).toBe(405);
      expect(unsupported.headers.get("allow")).toBe("POST");
    }
  });

  it("honors JSON Accept quality and specificity before any tool write", async () => {
    const g = await grant();
    for (const accept of ["application/json-seq", "application/json;q=0", "application/json;q=0, */*;q=1", "*/*;q=1, application/json;q=0", "application/*;q=0, */*;q=1", "application/json;q=2", "application/json;q=invalid", ""]) {
      const req = request(g.accessToken, rpc("tools/call", { name: "create_guide", arguments: draft }), { Accept: accept });
      expect((await POST(req)).status).toBe(406);
      expect(req.bodyUsed).toBe(false);
    }
    expect(await ownedDb().collection("guides").countDocuments({ slug: /^mcp-http-/ })).toBe(0);
    for (const accept of ["Application/JSON", "application/*", "application/json;q=0.1, */*;q=0", "application/json;q=1, application/*;q=0", "application/json;Q=0.5", "application/json;q=0.1, application/json;q=0.8"]) {
      expect((await POST(request(g.accessToken, rpc("server/discover"), { Accept: accept }))).status).toBe(200);
    }
  });

  it("serves stateless 2025 clients through the same scope checks and drops notifications", async () => {
    const reader = await grant(["guide.read"]);
    const init = await POST(legacy(reader.accessToken, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "gemini", version: "1" } }));
    expect(init.status).toBe(200);
    expect((await legacyBody(init)).result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} } });

    const listed = await POST(legacy(reader.accessToken, "tools/list", {}, 2, { "MCP-Protocol-Version": "2025-06-18" }));
    expect(listed.status).toBe(200);
    expect((await legacyBody(listed)).result.tools.map((tool: { name: string }) => tool.name)).toContain("list_guides");

    const read = await POST(legacy(reader.accessToken, "tools/call", { name: "list_guides", arguments: {} }, 3));
    expect(read.status).toBe(200);
    expect((await legacyBody(read)).result.isError).not.toBe(true);

    const write = await POST(legacy(reader.accessToken, "tools/call", { name: "create_guide", arguments: draft }, 4));
    expect(write.status).toBe(403);
    expect(write.headers.get("www-authenticate")).toContain('scope="guide.read guide.create"');

    const g = await grant();
    const batchCall = { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "create_guide", arguments: draft } };
    const batch = legacy(g.accessToken, "tools/call");
    const batched = await POST(new Request(batch, { body: JSON.stringify([batchCall, { ...batchCall, id: 6 }]) }));
    expect(batched.status).toBe(400);
    expect((await batched.json()).error.code).toBe(-32600);

    const legacyNotif = request(g.accessToken, { jsonrpc: "2.0", method: "notifications/initialized" });
    legacyNotif.headers.delete("MCP-Protocol-Version");
    legacyNotif.headers.delete("Mcp-Method");
    expect((await POST(legacyNotif)).status).toBe(202);

    expect(await ownedDb().collection("guides").countDocuments({ slug: /^mcp-http-/ })).toBe(0);
  });

  it("returns 429 with Retry-After without writing, while preserving CORS, discovery and other grants", async () => {
    const g = await grant();
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now);
    const label = `mcp-grant:${g.grantId}`;
    for (let i = 0; i < MCP_TOOL_CALLS_PER_MINUTE; i += 1) consumeMcpToolCall(label);

    const limited = await POST(request(g.accessToken, rpc("tools/call", { name: "create_guide", arguments: draft }), { Origin: "https://gemini.google.com" }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("access-control-allow-origin")).toBe("https://gemini.google.com");
    expect(limited.headers.get("access-control-expose-headers")).toContain("Retry-After");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await limited.json()).error.code).toBe(429);
    expect((await POST(request(g.accessToken, rpc("server/discover")))).status).toBe(200);

    const other = await grant();
    expect((await call(other.accessToken, "list_guides")).response.status).toBe(200);

    expect(await ownedDb().collection("guides").countDocuments({ slug: /^mcp-http-/ })).toBe(0);
  });

  it("filters read-only tools and returns minimal 403 step-up scopes, including compound write scopes", async () => {
    const readOnly = await grant(["guide.read"]);
    const tools = await (await POST(request(readOnly.accessToken, rpc("tools/list")))).json();
    expect(tools.result.tools.map((t: { name: string }) => t.name)).toEqual(["list_guides", "get_guide"]);

    const denied = await call(readOnly.accessToken, "create_guide", draft);
    expect(denied.response.status).toBe(403);
    expect(denied.response.headers.get("www-authenticate")).toContain('scope="guide.read guide.create"');

    const selfDeclaredAdmin = await POST(request(readOnly.accessToken, rpc("tools/call", {
      name: "create_guide",
      arguments: draft,
      _meta: { ...meta, "io.modelcontextprotocol/clientInfo": { name: "admin", version: "1" }, "io.modelcontextprotocol/clientCapabilities": { admin: true, scopes: allScopes } },
    })));
    expect(selfDeclaredAdmin.status).toBe(403);

    const creator = await grant(["guide.read", "guide.create"]);
    for (const publication of [{ publish: true }, { status: "published" }]) {
      const deniedPublish = await call(creator.accessToken, "create_guide", { ...draft, ...publication });
      expect(deniedPublish.response.status).toBe(403);
      expect(deniedPublish.response.headers.get("www-authenticate")).toContain('scope="guide.read guide.create guide.publish"');
    }
    expect(await ownedDb().collection("guides").countDocuments({ slug: draft.slug })).toBe(0);

    for (const [args, scope] of [
      [{ slug: draft.slug, upsertBySlug: true }, "guide.update"],
      [{ coverImageUrl: "https://example.test/photo.jpg" }, "image.upload"],
      [{ coverImageBase64: "abc" }, "image.upload"],
    ] as const) {
      const denied = await call(creator.accessToken, "create_guide", args);
      expect(denied.response.status).toBe(403);
      expect(denied.response.headers.get("www-authenticate")).toContain(scope);
    }

    const editor = await grant(["guide.read", "guide.update"]);
    for (const [fields, scope] of [[{ coverImageBase64: "abc" }, "image.upload"], [{ publish: true }, "guide.publish"]] as const) {
      const denied = await call(editor.accessToken, "update_guide", { slug: draft.slug, expectedRevision: 1, ...fields });
      expect(denied.response.status).toBe(403);
      expect(denied.response.headers.get("www-authenticate")).toContain(scope);
    }

    const uploader = await grant(["guide.read", "image.upload", "attachment.upload"]);
    const deniedCoverUpdate = await call(uploader.accessToken, "upload_image", {
      url: "https://images.example.test/pic.png",
      alt: "封面",
      guideId: "a".repeat(24),
      expectedRevision: 1,
    });
    expect(deniedCoverUpdate.response.status).toBe(403);
    expect(deniedCoverUpdate.response.headers.get("www-authenticate")).toContain('scope="guide.read image.upload guide.update"');

    const deniedAttachUpdate = await call(uploader.accessToken, "upload_attachment", {
      name: "route.gpx",
      type: "gpx",
      content: "<gpx></gpx>",
      guideId: "a".repeat(24),
      expectedRevision: 1,
    });
    expect(deniedAttachUpdate.response.status).toBe(403);
    expect(deniedAttachUpdate.response.headers.get("www-authenticate")).toContain('scope="guide.read attachment.upload guide.update"');

    expect(await ownedDb().collection("guides").countDocuments({ slug: /^mcp-http-/ })).toBe(0);
  });

  it("distinguishes protocol errors from tool validation/business errors and prohibits delete/config writes", async () => {
    const g = await grant();
    for (const method of ["delete_guide", "config/manage", "upload"]) {
      const res = await POST(request(g.accessToken, rpc(method, { role: "admin" })));
      expect(res.status).toBe(404);
      expect((await res.json()).error.code).toBe(-32601);
    }

    for (const name of ["delete_guide", "unpublish_guide", "manage_config"]) {
      const res = await call(g.accessToken, name, { id: "a".repeat(24) });
      expect(res.response.status).toBe(200);
      expect(res.body.error.code).toBe(-32602);
    }

    const invalid = await call(g.accessToken, "create_guide", { ...draft, role: "admin" });
    expect(invalid.response.status).toBe(200);
    expect(invalid.body.result.isError).toBe(true);
    expect(JSON.parse(invalid.body.result.content[0].text)).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });

    const missing = await call(g.accessToken, "get_guide", { id: "a".repeat(24) });
    expect(missing.body.result).toMatchObject({ isError: true, structuredContent: { error: { code: "NOT_FOUND" } } });

    expect(await ownedDb().collection("guides").countDocuments({ slug: /^mcp-http-/ })).toBe(0);
    for (const body of [[rpc("server/discover")], { ...rpc("server/discover"), role: "admin" }]) {
      expect((await POST(request(g.accessToken, body))).status).toBe(400);
    }
  });

  it("rejects forbidden Origins and unsupported headers and bounds actual bytes before dispatch", async () => {
    const g = await grant();
    for (const bad of ["null", "https://evil.example.test"]) {
      const denied = await POST(request(g.accessToken, rpc("server/discover"), { Origin: bad }));
      expect(denied.status).toBe(403);
      expect(denied.headers.get("access-control-allow-origin")).toBeNull();
    }
    expect((await POST(request(g.accessToken, rpc("server/discover"), { Origin: origin }))).status).toBe(200);
    const geminiRes = await POST(request(g.accessToken, rpc("server/discover"), { Origin: "https://gemini.google.com" }));
    expect(geminiRes.status).toBe(200);
    expect(geminiRes.headers.get("access-control-allow-origin")).toBe("https://gemini.google.com");

    const optionsRes = await OPTIONS(new Request(origin + "/mcp", { method: "OPTIONS", headers: { Origin: "https://gemini.google.com" } }));
    expect(optionsRes.status).toBe(204);
    expect(optionsRes.headers.get("access-control-allow-origin")).toBe("https://gemini.google.com");

    expect((await POST(request(g.accessToken, rpc("server/discover"), { "MCP-Protocol-Version": "2099-01-01" }))).status).toBe(400);
    expect((await POST(request(g.accessToken, rpc("server/discover"), { Accept: "text/event-stream" }))).status).toBe(406);

    const headers = { Authorization: `Bearer ${g.accessToken}`, "Content-Type": "application/json" };
    const malformed = await POST(new Request(origin + "/mcp", { method: "POST", headers, body: "{" }));
    expect(malformed.status).toBe(400);
    expect((await malformed.json()).error.code).toBe(-32700);

    const tooLarge = await POST(request(g.accessToken, { padding: "x".repeat(8 * 1024 * 1024) }));
    expect(tooLarge.status).toBe(413);
    expect(await ownedDb().collection("guides").countDocuments({ slug: /^mcp-http-/ })).toBe(0);
  });
});
