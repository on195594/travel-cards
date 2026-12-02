import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertAdminOrToken, type AdminActor } from "@/lib/admin";
import type { ApiActor } from "@/lib/capabilities";
import { authenticateMcpOAuthAccessToken, getMcpResource, issueMcpOAuthAccessGrant } from "@/lib/mcp/access-grants";
import { authorizeMcpClient, registerMcpClient, revokeMcpClient } from "@/lib/mcp/oauth-clients";

const runId = process.env.TRAVEL_CARDS_TEST_RUN_ID;
if (!runId || !/^[a-z0-9_]+$/.test(runId)) throw new Error("Run database tests through npm test");
const admin: AdminActor = { authKind: "session", actorLabel: "admin@example.test", user: { id: "admin", email: "admin@example.test" } };
const automation: AdminActor = { ...admin, authKind: "token", actorLabel: "api-token" };
const readOnly: ApiActor = { authKind: "restricted-ai", actorLabel: "other-client", scopes: ["guide.read"] };
const scopes = ["guide.read", "guide.create", "guide.update", "guide.publish", "image.upload", "attachment.upload"];

function ownedDb() {
  if (!mongoose.connection.db || mongoose.connection.db.databaseName !== `travel_cards_test_${runId}`) throw new Error("Refusing non-test database access");
  return mongoose.connection.db;
}

const origin = "https://travel.example.test";

async function oauthIssue(grantedScopes = scopes) {
  const client = await registerMcpClient({
    redirect_uris: ["https://fake-client.example.test/callback"],
    token_endpoint_auth_method: "none",
    scope: grantedScopes.join(" "),
  });
  await authorizeMcpClient(admin, client.client_id, grantedScopes as Parameters<typeof authorizeMcpClient>[2]);
  return {
    clientId: client.client_id,
    ...await issueMcpOAuthAccessGrant(admin, { clientId: client.client_id, scopes: grantedScopes }),
  };
}

beforeEach(() => {
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("MCP_OAUTH_ENABLED", "true");
  vi.stubEnv("HERMES_API_TOKEN", "legacy-automation-test-token-12345");
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (!mongoose.connection.db) return;
  const db = ownedDb();
  for (const collection of ["mcp_oauth_clients", "mcp_oauth_registration_windows", "mcp_access_grants"]) {
    await db.collection(collection).deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  global.mongooseConnection = undefined;
});

describe("OAuth MCP access grant lifecycle (fake admin consent, isolated MongoDB)", () => {
  it("generates unique long-lived tokens and stores only a digest, with expiry and indexes", async () => {
    const audit = vi.spyOn(console, "info").mockImplementation(() => {});
    const grant = await oauthIssue();
    const second = await oauthIssue();
    expect(grant.accessToken).toMatch(/^tc_mcp_[A-Za-z0-9_-]{43}$/);
    expect(second.accessToken).not.toBe(grant.accessToken);
    expect(grant).toMatchObject({ resource: "https://travel.example.test/mcp", tokenType: "Bearer", expiresIn: 100 * 365 * 24 * 3600, scopes });
    const row = await ownedDb().collection("mcp_access_grants").findOne({ _id: new mongoose.Types.ObjectId(grant.grantId) });
    expect(row!.tokenHash).toBe(createHash("sha256").update(grant.accessToken).digest("hex"));
    expect(JSON.stringify(row)).not.toContain(grant.accessToken);
    expect(new Date(row!.expiresAt).toISOString()).toBe(grant.expiresAt);
    expect(new Date(grant.expiresAt).getTime() - Date.now()).toBeGreaterThan(99 * 365 * 24 * 3600 * 1000);
    const indexes = await ownedDb().collection("mcp_access_grants").indexes();
    expect(indexes).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: { tokenHash: 1 }, unique: true }),
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    ]));
    expect(JSON.stringify(audit.mock.calls)).not.toContain(grant.accessToken);
    const actor = await authenticateMcpOAuthAccessToken(`Bearer ${grant.accessToken}`, grant.resource);
    expect(actor).toEqual({ authKind: "restricted-ai", actorLabel: `mcp-grant:${grant.grantId}`, scopes });
  });

  it.each([automation, readOnly])("denies signing and revocation to $authKind", async (actor) => {
    await expect(issueMcpOAuthAccessGrant(actor, { clientId: "fake-registered-client", scopes })).rejects.toMatchObject({ status: 403 });
    await expect(revokeMcpClient(actor, "tc_oauth_" + "a".repeat(43))).rejects.toMatchObject({ status: 403 });
  });

  it.each([
    { scopes: [] },
    { scopes: ["guide.publish"] },
    { scopes: ["guide.read", "guide.read"] },
    { scopes: ["guide.read", "guide.delete"] },
    { scopes: ["guide.read", "config.manage"] },
    { scopes: ["guide.read", "assistant.use"] },
  ])("rejects invalid scopes %j", async (input) => {
    await expect(issueMcpOAuthAccessGrant(admin, { clientId: "fake-registered-client", ...input })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("rejects self-reported roles, custom lifetime/resource and invalid client identifiers", async () => {
    for (const extra of [{ authKind: "session" }, { expiresIn: 86400 }, { resource: "https://other.test/mcp" }]) {
      await expect(issueMcpOAuthAccessGrant(admin, { clientId: "fake-registered-client", scopes, ...extra })).rejects.toMatchObject({ name: "ZodError" });
    }
    await expect(issueMcpOAuthAccessGrant(admin, { clientId: { $ne: null }, scopes })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("rejects missing, malformed, legacy administrator and unknown tokens", async () => {
    const grant = await oauthIssue();
    for (const header of [null, "", "Basic test", "Bearer legacy-automation-test-token-12345", `Bearer tc_mcp_${"a".repeat(43)}`, `Bearer ${grant.accessToken} extra`]) {
      await expect(authenticateMcpOAuthAccessToken(header, grant.resource)).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    }
    expect(() => assertAdminOrToken(null, `Bearer ${grant.accessToken}`)).toThrow(expect.objectContaining({ status: 401 }));
    expect(assertAdminOrToken(null, "Bearer legacy-automation-test-token-12345").authKind).toBe("token");
  });

  it("binds tokens to the exact configured MCP resource, not probe, REST or another host", async () => {
    const grant = await oauthIssue();
    for (const resource of ["https://travel.example.test/api/mcp", "https://travel.example.test/api/mcp-probe", "https://travel.example.test/api/guides", `${grant.resource}/`, "https://other.test/mcp"]) {
      await expect(authenticateMcpOAuthAccessToken(`Bearer ${grant.accessToken}`, resource)).rejects.toMatchObject({ status: 401 });
    }
    vi.stubEnv("AUTH_URL", "https://other.test");
    await expect(authenticateMcpOAuthAccessToken(`Bearer ${grant.accessToken}`, getMcpResource())).rejects.toMatchObject({ status: 401 });
  });

  it("requires HTTPS except for loopback development", () => {
    for (const origin of ["http://localhost:3100", "http://127.0.0.1:3100", "http://[::1]:3100"]) {
      vi.stubEnv("AUTH_URL", origin);
      expect(getMcpResource()).toBe(`${origin}/mcp`);
    }
    vi.stubEnv("AUTH_URL", "http://travel.example.test");
    expect(() => getMcpResource()).toThrow("HTTPS");
  });

  it("rejects expired tokens even when the database has not performed TTL cleanup", async () => {
    const grant = await oauthIssue();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(grant.expiresAt));
    expect(await ownedDb().collection("mcp_access_grants").countDocuments({ _id: new mongoose.Types.ObjectId(grant.grantId) })).toBe(1);
    await expect(authenticateMcpOAuthAccessToken(`Bearer ${grant.accessToken}`, grant.resource)).rejects.toMatchObject({ status: 401 });
  });

  it("rechecks persistent revocation, isolates other grants, and survives reconnection", async () => {
    const grant = await oauthIssue();
    const other = await oauthIssue();
    const revokedGrant = await oauthIssue();
    await authenticateMcpOAuthAccessToken(`Bearer ${grant.accessToken}`, grant.resource);
    await revokeMcpClient(admin, grant.clientId);
    await revokeMcpClient(admin, grant.clientId);
    await ownedDb().collection("mcp_access_grants").updateOne(
      { _id: new mongoose.Types.ObjectId(revokedGrant.grantId) },
      { $set: { revokedAt: new Date() } },
    );
    await mongoose.disconnect();
    global.mongooseConnection = undefined;
    await expect(authenticateMcpOAuthAccessToken(`Bearer ${grant.accessToken}`, grant.resource)).rejects.toMatchObject({ status: 401 });
    await expect(authenticateMcpOAuthAccessToken(`Bearer ${revokedGrant.accessToken}`, revokedGrant.resource)).rejects.toMatchObject({ status: 401 });
    await expect(authenticateMcpOAuthAccessToken(`Bearer ${other.accessToken}`, other.resource)).resolves.toMatchObject({ authKind: "restricted-ai" });
    await expect(revokeMcpClient(admin, "invalid-id")).rejects.toMatchObject({ status: 400, code: "invalid_client" });
  });
});
