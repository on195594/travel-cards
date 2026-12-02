import { createHash, randomBytes } from "node:crypto";
import mongoose, { Schema } from "mongoose";
import { z } from "zod";
import { logAdminAction } from "@/lib/admin";
import { AI_GUIDE_SCOPES, assertCapability, type AiGuideScope, type ApiActor } from "@/lib/capabilities";
import { connectDb } from "@/lib/db";
import { getAuthEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { ensureMcpModelReady } from "@/lib/mcp/model-ready";
import { findRegisteredMcpClient, MCP_OAUTH_CLIENT_COLLECTION, type RegisteredMcpClient } from "@/lib/mcp/oauth-clients";

const grantInput = z.object({
  clientId: z.string().regex(/^[a-zA-Z0-9._-]{1,128}$/),
  scopes: z.array(z.enum(AI_GUIDE_SCOPES)).min(1).max(AI_GUIDE_SCOPES.length)
    .refine((scopes) => new Set(scopes).size === scopes.length, "scopes 不可重复")
    .refine((scopes) => scopes.includes("guide.read"), "需要 guide.read 基础权限"),
}).strict();
const lifetimeSeconds = 100 * 365 * 24 * 3600;

const grantSchema = new Schema({
  tokenHash: { type: String, required: true, select: false },
  clientId: { type: String, required: true },
  oauthClientId: String,
  resource: { type: String, required: true },
  scopes: { type: [String], enum: AI_GUIDE_SCOPES, required: true },
  expiresAt: { type: Date, required: true },
  revokedAt: Date,
}, { timestamps: true, versionKey: false });
grantSchema.index({ tokenHash: 1 }, { unique: true });
grantSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const GrantModel = mongoose.models.McpAccessGrant || mongoose.model("McpAccessGrant", grantSchema, "mcp_access_grants");

async function ready() {
  await connectDb();
  await ensureMcpModelReady(GrantModel);
}
function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
function unauthorized(): never {
  throw new HttpError(401, "UNAUTHORIZED", "需要有效的 MCP 访问令牌");
}

export function getMcpResource(): string {
  const origin = new URL(getAuthEnv().authOrigin);
  if (origin.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) {
    throw new Error("MCP authorization requires HTTPS outside loopback development");
  }
  return new URL("/mcp", origin).href;
}

export async function issueMcpOAuthAccessGrant(
  actor: ApiActor,
  input: unknown,
  verifiedClient?: RegisteredMcpClient,
) {
  assertCapability(actor, "config.manage");
  const { clientId, scopes } = grantInput.parse(input);
  const client = verifiedClient && verifiedClient.clientId === clientId
    ? verifiedClient
    : await findRegisteredMcpClient(clientId);
  if (!client?.authorizedAt || scopes.some((scope) => !client.authorizedScopes?.includes(scope))) unauthorized();
  const resource = getMcpResource();
  const accessToken = `tc_mcp_${randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + lifetimeSeconds * 1000);
  await ready();
  const grant = await GrantModel.create({
    tokenHash: digest(accessToken),
    clientId,
    oauthClientId: client.clientId,
    resource,
    scopes,
    expiresAt,
  });
  logAdminAction(actor, "mcp.grant.issue", null, null, null);
  // This is the only return of the plaintext token. Never log or supply it to an LLM.
  return { grantId: String(grant._id), accessToken, tokenType: "Bearer" as const, expiresIn: lifetimeSeconds, expiresAt: expiresAt.toISOString(), resource, scopes };
}

export async function authenticateMcpOAuthAccessToken(
  authHeader: string | null,
  resource: string,
): Promise<Extract<ApiActor, { authKind: "restricted-ai" }>> {
  if (process.env.MCP_OAUTH_ENABLED !== "true") unauthorized();
  const match = authHeader?.match(/^Bearer\s+(tc_mcp_[A-Za-z0-9_-]{43})$/i);
  if (!match || resource !== getMcpResource()) unauthorized();
  await ready();
  // Expiry/revocation are checked on every request; TTL deletion is cleanup, not authorization.
  const now = new Date();
  const [grant] = await GrantModel.aggregate([
    { $match: { tokenHash: digest(match[1]), resource, expiresAt: { $gt: now }, revokedAt: { $exists: false } } },
    { $lookup: {
      from: MCP_OAUTH_CLIENT_COLLECTION,
      localField: "oauthClientId",
      foreignField: "clientId",
      pipeline: [
        { $match: { expiresAt: { $gt: now }, revokedAt: null } },
        { $project: { _id: 0, authorizedAt: 1, authorizedScopes: 1 } },
      ],
      as: "clients",
    } },
    { $project: { clientId: 1, oauthClientId: 1, scopes: 1, client: { $arrayElemAt: ["$clients", 0] } } },
  ]);
  if (!grant?.oauthClientId) unauthorized();
  const client = grant.client;
  const scopes: unknown[] = Array.isArray(grant.scopes) ? grant.scopes : [];
  if (
    !/^tc_oauth_[A-Za-z0-9_-]{43}$/.test(grant.oauthClientId) ||
    grant.clientId !== grant.oauthClientId ||
    !client?.authorizedAt ||
    !scopes.includes("guide.read") ||
    scopes.some((scope) => !AI_GUIDE_SCOPES.includes(scope as AiGuideScope) || !client.authorizedScopes?.includes(scope))
  ) unauthorized();
  return { authKind: "restricted-ai", actorLabel: `mcp-grant:${String(grant._id)}`, scopes: scopes as AiGuideScope[] };
}
