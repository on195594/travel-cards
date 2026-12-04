import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertAdminOrToken } from "@/lib/admin";
import type { AiGuideScope } from "@/lib/capabilities";
import { authenticateMcpOAuthAccessToken, getMcpResource, issueMcpAccessToken } from "@/lib/mcp/access-grants";
import { authorizeMcpClient, registerMcpClient, revokeMcpClient } from "@/lib/mcp/oauth-clients";

const runId = process.env.TRAVEL_CARDS_TEST_RUN_ID;
if (!runId || !/^[a-z0-9_]+$/.test(runId)) throw new Error("Run database tests through npm test");
const scopes: AiGuideScope[] = ["guide.read", "guide.create", "guide.update", "guide.publish", "image.upload", "attachment.upload"];

function ownedDb() {
  if (!mongoose.connection.db || mongoose.connection.db.databaseName !== `travel_cards_test_${runId}`) throw new Error("Refusing non-test database access");
  return mongoose.connection.db;
}

const origin = "https://travel.example.test";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

async function oauthIssue(grantedScopes = scopes) {
  const client = await registerMcpClient({
    redirect_uris: ["https://fake-client.example.test/callback"],
    token_endpoint_auth_method: "none",
    scope: grantedScopes.join(" "),
  });
  await authorizeMcpClient(client.client_id, grantedScopes);
  const accessToken = await issueMcpAccessToken(client.client_id, grantedScopes);
  const row = await ownedDb().collection("mcp_access_grants").findOne({ tokenHash: digest(accessToken) });
  return { clientId: client.client_id, accessToken, grantId: String(row!._id), expiresAt: row!.expiresAt as Date };
}

const bearer = (token: string) => `Bearer ${token}`;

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
    const grant = await oauthIssue();
    const second = await oauthIssue();
    expect(grant.accessToken).toMatch(/^tc_mcp_[A-Za-z0-9_-]{43}$/);
    expect(second.accessToken).not.toBe(grant.accessToken);
    const row = await ownedDb().collection("mcp_access_grants").findOne({ _id: new mongoose.Types.ObjectId(grant.grantId) });
    expect(row).toMatchObject({ clientId: grant.clientId, resource: "https://travel.example.test/mcp", scopes });
    expect(JSON.stringify(row)).not.toContain(grant.accessToken);
    expect(grant.expiresAt.getTime() - Date.now()).toBeGreaterThan(99 * 365 * 24 * 3600 * 1000);
    const indexes = await ownedDb().collection("mcp_access_grants").indexes();
    expect(indexes).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: { tokenHash: 1 }, unique: true }),
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    ]));
    const actor = await authenticateMcpOAuthAccessToken(bearer(grant.accessToken));
    expect(actor).toEqual({ authKind: "restricted-ai", actorLabel: `mcp-grant:${grant.grantId}`, scopes });
  });

  it("rejects missing, malformed, legacy administrator and unknown tokens", async () => {
    const grant = await oauthIssue();
    for (const header of [null, "", "Basic test", "Bearer legacy-automation-test-token-12345", `Bearer tc_mcp_${"a".repeat(43)}`, `Bearer ${grant.accessToken} extra`]) {
      await expect(authenticateMcpOAuthAccessToken(header)).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    }
    expect(() => assertAdminOrToken(null, bearer(grant.accessToken))).toThrow(expect.objectContaining({ status: 401 }));
    expect(assertAdminOrToken(null, "Bearer legacy-automation-test-token-12345").authKind).toBe("token");
  });

  it("rejects tokens when OAuth is disabled, the client was never authorized, or the configured resource changed", async () => {
    const grant = await oauthIssue();
    vi.stubEnv("MCP_OAUTH_ENABLED", "false");
    await expect(authenticateMcpOAuthAccessToken(bearer(grant.accessToken))).rejects.toMatchObject({ status: 401 });
    vi.stubEnv("MCP_OAUTH_ENABLED", "true");

    const unapproved = await registerMcpClient({ redirect_uris: ["https://fake-client.example.test/callback"], token_endpoint_auth_method: "none" });
    const orphan = await issueMcpAccessToken(unapproved.client_id, ["guide.read"]);
    await expect(authenticateMcpOAuthAccessToken(bearer(orphan))).rejects.toMatchObject({ status: 401 });

    vi.stubEnv("AUTH_URL", "https://other.test");
    await expect(authenticateMcpOAuthAccessToken(bearer(grant.accessToken))).rejects.toMatchObject({ status: 401 });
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
    vi.setSystemTime(grant.expiresAt);
    expect(await ownedDb().collection("mcp_access_grants").countDocuments({ _id: new mongoose.Types.ObjectId(grant.grantId) })).toBe(1);
    await expect(authenticateMcpOAuthAccessToken(bearer(grant.accessToken))).rejects.toMatchObject({ status: 401 });
  });

  it("rechecks persistent revocation, isolates other grants, and survives reconnection", async () => {
    const grant = await oauthIssue();
    const other = await oauthIssue();
    const revokedGrant = await oauthIssue();
    await authenticateMcpOAuthAccessToken(bearer(grant.accessToken));
    await revokeMcpClient(grant.clientId);
    await revokeMcpClient(grant.clientId);
    await ownedDb().collection("mcp_access_grants").updateOne(
      { _id: new mongoose.Types.ObjectId(revokedGrant.grantId) },
      { $set: { revokedAt: new Date() } },
    );
    await mongoose.disconnect();
    await expect(authenticateMcpOAuthAccessToken(bearer(grant.accessToken))).rejects.toMatchObject({ status: 401 });
    await expect(authenticateMcpOAuthAccessToken(bearer(revokedGrant.accessToken))).rejects.toMatchObject({ status: 401 });
    await expect(authenticateMcpOAuthAccessToken(bearer(other.accessToken))).resolves.toMatchObject({ authKind: "restricted-ai" });
  });
});
